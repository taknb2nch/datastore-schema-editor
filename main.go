package main

import (
	"embed"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
)

//go:embed dist
var assets embed.FS

func handler() http.Handler {
	root, err := fs.Sub(assets, "dist")

	if err != nil {
		panic(err)
	}

	mux := http.NewServeMux()
	files := http.FileServerFS(root)

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "connect-src 'none'; form-action 'none'")

		if r.URL.Path == "/assets/" {
			http.NotFound(w, r)

			return
		}

		files.ServeHTTP(w, r)
	})

	return mux
}

func main() {
	addr := os.Getenv("HTTP_ADDR")

	if addr == "" {
		addr = "127.0.0.1:8080"
	}

	listener, err := net.Listen("tcp", addr)

	if err != nil {
		log.Fatal(err)
	}

	bound := listener.Addr().(*net.TCPAddr)

	if !bound.IP.IsLoopback() {
		log.Printf("Listening on %s without authentication", bound)
	}

	if bound.IP.IsUnspecified() {
		fmt.Printf("http://localhost:%d\n", bound.Port)
	} else {
		fmt.Printf("http://%s\n", bound)
	}

	log.Fatal(http.Serve(listener, handler()))
}
