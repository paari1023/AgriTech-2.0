package application

import (
	"crypto/subtle"
	"sync"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
)

const (
	emailVerificationProofTTL = 15 * time.Minute
	maxEmailProofEntries      = 10_000
)

type emailVerificationProofEntry struct {
	invitationTokenHash [32]byte
	email               string
	firebaseUID         string
	verifiedByEmailLink bool
	expiresAt           time.Time
}

// emailVerificationProofStore holds short-lived, single-use proofs issued by
// Go after verifying a Firebase Email Link ID token against a pending
// PostgreSQL invitation. Only SHA-256 digests of proof tokens are stored.
type emailVerificationProofStore struct {
	mu      sync.Mutex
	entries map[[32]byte]emailVerificationProofEntry
	ttl     time.Duration
	now     func() time.Time
}

func newEmailVerificationProofStore() *emailVerificationProofStore {
	return &emailVerificationProofStore{
		entries: make(map[[32]byte]emailVerificationProofEntry),
		ttl:     emailVerificationProofTTL,
		now:     time.Now,
	}
}

func (s *emailVerificationProofStore) issue(
	invitationTokenHash [32]byte,
	verifiedEmail string,
	firebaseUID string,
	verifiedByEmailLink bool,
) (string, time.Time, error) {
	rawProof, digest, err := newOpaqueToken()
	if err != nil {
		return "", time.Time{}, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	s.pruneLocked(now)
	if len(s.entries) >= maxEmailProofEntries {
		// Evict the oldest expiring entry to bound memory safely.
		var oldestKey [32]byte
		var oldestTime time.Time
		first := true
		for k, v := range s.entries {
			if first || v.expiresAt.Before(oldestTime) {
				oldestKey = k
				oldestTime = v.expiresAt
				first = false
			}
		}
		if !first {
			delete(s.entries, oldestKey)
		}
	}

	expiresAt := now.Add(s.ttl)
	s.entries[digest] = emailVerificationProofEntry{
		invitationTokenHash: invitationTokenHash,
		email:               verifiedEmail,
		firebaseUID:         firebaseUID,
		verifiedByEmailLink: verifiedByEmailLink,
		expiresAt:           expiresAt,
	}
	return rawProof, expiresAt, nil
}

func (s *emailVerificationProofStore) lookup(rawProof string) (emailVerificationProofEntry, [32]byte, error) {
	digest, err := tokenDigest(rawProof)
	if err != nil {
		return emailVerificationProofEntry{}, [32]byte{}, ports.ErrInvalidEmailProof
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	entry, ok := s.entries[digest]
	if !ok {
		return emailVerificationProofEntry{}, [32]byte{}, ports.ErrInvalidEmailProof
	}
	if !now.Before(entry.expiresAt) {
		delete(s.entries, digest)
		return emailVerificationProofEntry{}, [32]byte{}, ports.ErrInvalidEmailProof
	}
	return entry, digest, nil
}

func (s *emailVerificationProofStore) validate(
	rawProof string,
	invitationTokenHash [32]byte,
) (emailVerificationProofEntry, [32]byte, error) {
	digest, err := tokenDigest(rawProof)
	if err != nil {
		return emailVerificationProofEntry{}, [32]byte{}, ports.ErrInvalidEmailProof
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	entry, ok := s.entries[digest]
	if !ok {
		return emailVerificationProofEntry{}, [32]byte{}, ports.ErrInvalidEmailProof
	}
	if !now.Before(entry.expiresAt) {
		delete(s.entries, digest)
		return emailVerificationProofEntry{}, [32]byte{}, ports.ErrInvalidEmailProof
	}
	if subtle.ConstantTimeCompare(entry.invitationTokenHash[:], invitationTokenHash[:]) != 1 {
		return emailVerificationProofEntry{}, [32]byte{}, ports.ErrInvalidEmailProof
	}
	return entry, digest, nil
}

func (s *emailVerificationProofStore) consume(digest [32]byte) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.entries, digest)
}

func (s *emailVerificationProofStore) invalidateForInvitation(invitationTokenHash [32]byte) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, v := range s.entries {
		if subtle.ConstantTimeCompare(v.invitationTokenHash[:], invitationTokenHash[:]) == 1 {
			delete(s.entries, k)
		}
	}
}

func (s *emailVerificationProofStore) pruneLocked(now time.Time) {
	for k, v := range s.entries {
		if !now.Before(v.expiresAt) {
			delete(s.entries, k)
		}
	}
}
