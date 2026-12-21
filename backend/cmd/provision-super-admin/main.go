package main

import (
	"bufio"
	"crypto/rand"
	"encoding/base64"
	"flag"
	"fmt"
	"os"
	"strings"

	"golang.org/x/crypto/argon2"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

const (
	argonMemory      = 64 * 1024
	argonIterations  = 3
	argonParallelism = 1
	argonSaltLength  = 16
	argonKeyLength   = 32
)

// Controlled initial Super Admin provisioning helper.
// Generates an approved Argon2id hash from an operator-provided password (never hardcoded)
// and emits the exact DBA-only SQL statement for identity.provision_super_admin(...).
func main() {
	name := flag.String("name", "", "Super Admin display name (2-100 characters)")
	email := flag.String("email", "", "Super Admin work email")
	phone := flag.String("phone", "", "Optional Sri Lankan mobile number (+947xxxxxxxx or 07xxxxxxxx)")
	flag.Parse()

	cleanName := strings.TrimSpace(*name)
	if len([]rune(cleanName)) < 2 || len([]rune(cleanName)) > 100 {
		fmt.Fprintln(os.Stderr, "error: -name must contain 2 to 100 characters")
		os.Exit(1)
	}
	cleanEmail, err := domain.NormalizeWorkEmail(*email)
	if err != nil {
		fmt.Fprintln(os.Stderr, "error: -email must be a valid work email address")
		os.Exit(1)
	}
	normalizedPhone := ""
	if strings.TrimSpace(*phone) != "" {
		normalizedPhone, err = domain.NormalizePhone(*phone)
		if err != nil {
			fmt.Fprintln(os.Stderr, "error: -phone must be a valid Sri Lankan mobile number")
			os.Exit(1)
		}
	}

	fmt.Fprint(os.Stderr, "Enter Super Admin password (12-128 characters, read from stdin): ")
	reader := bufio.NewReader(os.Stdin)
	line, err := reader.ReadString('\n')
	if err != nil && len(line) == 0 {
		fmt.Fprintln(os.Stderr, "error: could not read password from stdin")
		os.Exit(1)
	}
	password := strings.TrimRight(line, "\r\n")
	if len(password) < 12 || len(password) > 128 {
		fmt.Fprintln(os.Stderr, "error: password must contain 12 to 128 characters")
		os.Exit(1)
	}

	salt := make([]byte, argonSaltLength)
	if _, err := rand.Read(salt); err != nil {
		fmt.Fprintln(os.Stderr, "error: could not generate salt")
		os.Exit(1)
	}
	key := argon2.IDKey([]byte(password), salt, argonIterations, argonMemory, argonParallelism, argonKeyLength)
	hash := fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
		argonMemory, argonIterations, argonParallelism,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(key))

	phoneSQL := "NULL"
	if normalizedPhone != "" {
		phoneSQL = quoteSQL(normalizedPhone)
	}
	fmt.Printf(
		"-- Run once with an approved database administrator connection after applying migration 007:\n"+
			"SELECT identity.provision_super_admin(%s, %s, %s, %s);\n",
		quoteSQL(cleanName),
		quoteSQL(cleanEmail),
		phoneSQL,
		quoteSQL(hash),
	)
}

func quoteSQL(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}
