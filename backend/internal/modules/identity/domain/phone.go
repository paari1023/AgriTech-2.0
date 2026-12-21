package domain

import (
	"errors"
	"regexp"
	"strings"
)

var sriLankanMobile = regexp.MustCompile(`^\+947\d{8}$`)
var ErrInvalidPhone = errors.New("invalid Sri Lankan mobile number")

func NormalizePhone(value string) (string, error) {
	value = strings.NewReplacer(" ", "", "-", "", "(", "", ")", "").Replace(strings.TrimSpace(value))
	switch {
	case strings.HasPrefix(value, "07"):
		value = "+94" + value[1:]
	case strings.HasPrefix(value, "947"):
		value = "+" + value
	}
	if !sriLankanMobile.MatchString(value) {
		return "", ErrInvalidPhone
	}
	return value, nil
}
