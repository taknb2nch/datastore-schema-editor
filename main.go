package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
)

//go:embed dist
var assets embed.FS

func handler() http.Handler {
	root, err := fs.Sub(assets, "dist")

	if err != nil {
		panic(err)
	}

	mux := http.NewServeMux()
	mux.Handle("GET /", http.FileServerFS(root))

	return mux
}

func main() {
	const addr = "127.0.0.1:8080"
	log.Printf("http://%s", addr)
	log.Fatal(http.ListenAndServe(addr, handler()))
}
