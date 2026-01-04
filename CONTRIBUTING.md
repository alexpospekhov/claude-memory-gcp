# Contributing to claude-memory-gcp

Thanks for your interest in contributing!

## Getting Started

1. Fork the repository
2. Clone your fork
3. Install dependencies: `npm install`
4. Create a branch: `git checkout -b feature/your-feature`

## Development

```bash
# Build
npm run build

# Type check
npm run typecheck

# Run tests
npm test
```

## Requirements

- Node.js 18+
- GCP project for testing (Cloud SQL + Vertex AI)

## Pull Request Process

1. Update README.md if needed
2. Update version in package.json following semver
3. Create PR with clear description
4. Wait for review

## Code Style

- TypeScript strict mode
- Use async/await (no callbacks)
- Descriptive variable names
- Comments for complex logic only

## Reporting Issues

- Use GitHub Issues
- Include: Node version, GCP region, error message
- Provide minimal reproduction steps

## License

By contributing, you agree that your contributions will be licensed under MIT License.
