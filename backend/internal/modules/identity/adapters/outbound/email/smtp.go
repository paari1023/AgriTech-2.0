package email

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"net"
	"net/smtp"
	"strings"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
)

type SMTPSender struct {
	host     string
	port     string
	username string
	password string
	from     string
}

func NewSMTPSender(cfg config.Config) *SMTPSender {
	return &SMTPSender{
		host:     strings.TrimSpace(cfg.SMTPHost),
		port:     strings.TrimSpace(cfg.SMTPPort),
		username: strings.TrimSpace(cfg.SMTPUsername),
		password: cfg.SMTPPassword,
		from:     strings.TrimSpace(cfg.SMTPFrom),
	}
}

func (s *SMTPSender) Configured() bool {
	return s.host != "" && s.from != ""
}

func (s *SMTPSender) Channel() string {
	return ports.DeliveryChannelSMTP
}

func (s *SMTPSender) RequiresEmailVerification() bool {
	return false
}

func (s *SMTPSender) SendInvitation(ctx context.Context, msg ports.InvitationEmail) error {
	if !s.Configured() {
		return errors.New("smtp email delivery is not configured")
	}
	if strings.ContainsAny(msg.To, "\r\n") || strings.ContainsAny(s.from, "\r\n") {
		return errors.New("invalid email address header")
	}
	port := s.port
	if port == "" {
		port = "587"
	}
	addr := net.JoinHostPort(s.host, port)
	dialer := &net.Dialer{Timeout: 8 * time.Second}
	tlsCfg := &tls.Config{ServerName: s.host, MinVersion: tls.VersionTLS12}
	var conn net.Conn
	var err error
	if port == "465" {
		conn, err = tls.DialWithDialer(dialer, "tcp", addr, tlsCfg)
	} else {
		conn, err = dialer.DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return fmt.Errorf("connect smtp server: %w", err)
	}
	deadline := time.Now().Add(10 * time.Second)
	if ctxDeadline, ok := ctx.Deadline(); ok && ctxDeadline.Before(deadline) {
		deadline = ctxDeadline
	}
	_ = conn.SetDeadline(deadline)
	client, err := smtp.NewClient(conn, s.host)
	if err != nil {
		_ = conn.Close()
		return fmt.Errorf("create smtp client: %w", err)
	}
	defer func() { _ = client.Close() }()

	if port != "465" {
		if ok, _ := client.Extension("STARTTLS"); ok {
			if err := client.StartTLS(tlsCfg); err != nil {
				return fmt.Errorf("start smtp tls: %w", err)
			}
		}
	}
	if s.username != "" {
		auth := smtp.PlainAuth("", s.username, s.password, s.host)
		if err := client.Auth(auth); err != nil {
			return fmt.Errorf("authenticate smtp: %w", err)
		}
	}
	if err := client.Mail(s.from); err != nil {
		return fmt.Errorf("smtp sender rejected: %w", err)
	}
	if err := client.Rcpt(msg.To); err != nil {
		return fmt.Errorf("smtp recipient rejected: %w", err)
	}
	writer, err := client.Data()
	if err != nil {
		return fmt.Errorf("open smtp message data: %w", err)
	}
	unitLine := ""
	if msg.UnitName != "" {
		unitLine = fmt.Sprintf("Assigned Unit: %s\r\n", sanitizeHeaderValue(msg.UnitName))
	}
	body := fmt.Sprintf(
		"From: AgriTech Platform <%s>\r\n"+
			"To: <%s>\r\n"+
			"Subject: AgriTech Administrator Invitation (%s)\r\n"+
			"MIME-Version: 1.0\r\n"+
			"Content-Type: text/plain; charset=utf-8\r\n\r\n"+
			"You have been invited to join the AgriTech platform as an administrator.\r\n\r\n"+
			"Assigned Role: %s\r\n"+
			"Sector: %s\r\n"+
			"%s"+
			"Invitation Expires: %s UTC\r\n\r\n"+
			"Accept your invitation and complete onboarding using the secure link below:\r\n"+
			"%s\r\n\r\n"+
			"For your security, AgriTech never sends passwords by email. This invitation is bound to %s and expires automatically.\r\n",
		s.from,
		msg.To,
		sanitizeHeaderValue(msg.SectorName),
		sanitizeHeaderValue(msg.RoleCode),
		sanitizeHeaderValue(msg.SectorName),
		unitLine,
		msg.ExpiresAt.UTC().Format("2006-01-02 15:04"),
		msg.OnboardingURL,
		msg.To,
	)
	if _, err := writer.Write([]byte(body)); err != nil {
		_ = writer.Close()
		return fmt.Errorf("write smtp message: %w", err)
	}
	if err := writer.Close(); err != nil {
		return fmt.Errorf("finish smtp message: %w", err)
	}
	return client.Quit()
}

func sanitizeHeaderValue(value string) string {
	return strings.NewReplacer("\r", "", "\n", "").Replace(strings.TrimSpace(value))
}

var _ ports.EmailSender = (*SMTPSender)(nil)
