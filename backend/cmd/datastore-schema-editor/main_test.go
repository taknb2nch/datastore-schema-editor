package main

import (
	"bytes"
	"io/fs"
	"net/http/httptest"
	"testing"

	"github.com/taknb2nch/datastore-schema-editor/web"
)

func TestStaticOnly(t *testing.T) {
	h := handler()

	for _, tc := range []struct {
		method, path string
		status       int
	}{
		{"GET", "/", 200},
		{"GET", "/LICENSE.txt", 404},
		{"GET", "/THIRD_PARTY_NOTICES.txt", 404},
		{"GET", "/licenses/react-flow.txt", 404},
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

func TestJavaScriptNotices(t *testing.T) {
	files := web.Files()
	assets, err := fs.Glob(files, "assets/*.js")

	if err != nil || len(assets) == 0 {
		t.Fatalf("JavaScript assets: %v, error: %v", assets, err)
	}

	for _, asset := range assets {
		data, err := fs.ReadFile(files, asset)

		if err != nil {
			t.Fatal(err)
		}

		for _, notice := range []string{"MIT License", "@xyflow/react ", "webkid GmbH", "\nreact ", "\nyaml "} {
			if !bytes.Contains(data, []byte(notice)) {
				t.Errorf("%s: missing notice %q", asset, notice)
			}
		}
	}
}
