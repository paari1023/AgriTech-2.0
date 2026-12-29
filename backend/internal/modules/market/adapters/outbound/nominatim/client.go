package nominatim

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	defaultBaseURL   = "https://nominatim.openstreetmap.org"
	defaultUserAgent = "AgriTech-Marketplace/2.0 (Sri Lanka Agricultural Supply Chain Platform)"
	defaultCacheTTL  = 5 * time.Minute
	maxCacheEntries  = 512
	maxResponseBytes = 512 * 1024
)

type cacheEntry struct {
	payload   json.RawMessage
	expiresAt time.Time
}

type Client struct {
	baseURL    string
	userAgent  string
	httpClient *http.Client
	cacheTTL   time.Duration

	mu    sync.RWMutex
	cache map[string]cacheEntry
}

type Option func(*Client)

func WithBaseURL(baseURL string) Option {
	return func(c *Client) {
		trimmed := strings.TrimRight(strings.TrimSpace(baseURL), "/")
		if trimmed != "" {
			c.baseURL = trimmed
		}
	}
}

func WithHTTPClient(httpClient *http.Client) Option {
	return func(c *Client) {
		if httpClient != nil {
			c.httpClient = httpClient
		}
	}
}

func NewClient(opts ...Option) *Client {
	c := &Client{
		baseURL:   defaultBaseURL,
		userAgent: defaultUserAgent,
		httpClient: &http.Client{
			Timeout: 6 * time.Second,
		},
		cacheTTL: defaultCacheTTL,
		cache:    make(map[string]cacheEntry),
	}
	for _, opt := range opts {
		opt(c)
	}
	return c
}

func (c *Client) SearchLocations(ctx context.Context, query string, limit int) (json.RawMessage, error) {
	trimmed := strings.TrimSpace(query)
	if len([]rune(trimmed)) < 2 {
		return json.RawMessage("[]"), nil
	}
	if limit <= 0 {
		limit = 10
	}
	if limit > 15 {
		limit = 15
	}

	cacheKey := fmt.Sprintf("search:%d:%s", limit, strings.ToLower(trimmed))
	if cached, ok := c.getCached(cacheKey); ok {
		return cached, nil
	}

	params := url.Values{}
	params.Set("format", "jsonv2")
	params.Set("addressdetails", "1")
	params.Set("namedetails", "1")
	params.Set("dedupe", "1")
	params.Set("countrycodes", "lk")
	params.Set("accept-language", "en")
	params.Set("limit", strconv.Itoa(limit))
	params.Set("q", trimmed)

	endpoint := c.baseURL + "/search?" + params.Encode()
	body, err := c.doJSONGet(ctx, endpoint)
	if err != nil {
		return nil, err
	}
	c.setCached(cacheKey, body)
	return body, nil
}

func (c *Client) ReverseGeocode(ctx context.Context, lat, lng float64) (json.RawMessage, error) {
	cacheKey := fmt.Sprintf("reverse:%.5f:%.5f", lat, lng)
	if cached, ok := c.getCached(cacheKey); ok {
		return cached, nil
	}

	params := url.Values{}
	params.Set("format", "jsonv2")
	params.Set("addressdetails", "1")
	params.Set("namedetails", "1")
	params.Set("accept-language", "en")
	params.Set("lat", strconv.FormatFloat(lat, 'f', 6, 64))
	params.Set("lon", strconv.FormatFloat(lng, 'f', 6, 64))

	endpoint := c.baseURL + "/reverse?" + params.Encode()
	body, err := c.doJSONGet(ctx, endpoint)
	if err != nil {
		return nil, err
	}
	c.setCached(cacheKey, body)
	return body, nil
}

func (c *Client) doJSONGet(ctx context.Context, endpoint string) (json.RawMessage, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", c.userAgent)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Accept-Language", "en")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("geocoding upstream status %d", resp.StatusCode)
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		return nil, err
	}
	if !json.Valid(raw) {
		return nil, fmt.Errorf("geocoding upstream returned invalid JSON")
	}
	return json.RawMessage(raw), nil
}

func (c *Client) getCached(key string) (json.RawMessage, bool) {
	now := time.Now()
	c.mu.RLock()
	entry, ok := c.cache[key]
	c.mu.RUnlock()
	if !ok || now.After(entry.expiresAt) {
		return nil, false
	}
	return entry.payload, true
}

func (c *Client) setCached(key string, payload json.RawMessage) {
	now := time.Now()
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.cache) >= maxCacheEntries {
		for k, v := range c.cache {
			if now.After(v.expiresAt) {
				delete(c.cache, k)
			}
		}
		if len(c.cache) >= maxCacheEntries {
			for k := range c.cache {
				delete(c.cache, k)
				break
			}
		}
	}
	copied := make(json.RawMessage, len(payload))
	copy(copied, payload)
	c.cache[key] = cacheEntry{
		payload:   copied,
		expiresAt: now.Add(c.cacheTTL),
	}
}
