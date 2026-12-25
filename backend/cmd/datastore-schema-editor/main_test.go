package main

import (
	"net/http/httptest"
	"testing"
)

func TestStaticOnly(t *testing.T) {
	h := handler()

	for _, tc := range []struct {
		method, path string
		status       int
	}{
		{"GET", "/", 200},
		{"GET", "/LICENSE.txt", 200},
		{"GET", "/THIRD_PARTY_NOTICES.txt", 200},
		{"GET", "/licenses/react-flow.txt", 200},
		{"GET", "/assets/", 404},
		{"GET", "/docs/sample/kinds.yaml", 404},
		{"POST", "/", 405},
	} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(tc.method, tc.path, nil))

		if w.Code != tc.status {
			t.Errorf("%s %s: got %d, want %d", tc.method, tc.path, w.Code, tc.status)
		}
	}
}
