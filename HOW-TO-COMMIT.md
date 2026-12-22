# Module Bundle for @KishaSystems (cropland)

Run these steps on **your own laptop** after @paari1023 pushes main and dev to $RepoUrl:

1. Clone and cut your branch from origin/dev:
   `powershell
   git clone https://github.com/paari1023/AgriTech-2.0.git
   cd AgriTech-2.0
   git checkout dev
   git checkout -b feature/AGR-3-cropland-module origin/dev
   `

2. Copy only the ackend/, rontend/, and database/ folders from this bundle into the AgriTech-2.0/ repo root (overwrite the placeholder files when prompted — do **not** copy HOW-TO-COMMIT.md).

3. Verify locally:
   `powershell
   cd backend
   go vet ./...
   go test ./...
   cd ..\frontend
   npm install
   npm run typecheck
   npm run lint
   npm test
   `

4. Commit under **your own GitHub account** and push:
   `powershell
   git add .
   git commit -m "feat(cropland): add crop and land management module [AGR-3]"
   git push -u origin feature/AGR-3-cropland-module
   `

5. Open a Pull Request into dev on GitHub.
