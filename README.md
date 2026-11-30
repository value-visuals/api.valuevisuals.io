# Value Visuals API

The back-end API for Value Visuals, a financial market
intelligence and portfolio visualization platform.

The API provides market data, historical asset valuations,
global asset rankings, portfolio management and account
services to the Value Visuals application.

## Technology Stack

- Node.js 22
- Express.js
- Firebase Admin SDK
- Cloud Firestore
- Firebase Authentication
- Docker
- GitHub Actions
- DigitalOcean App Platform
- Cloudflare

## Features

- Cryptocurrency market data
- Precious metals market data
- Historical asset prices and chart data
- Global asset market capitalization rankings
- Market intelligence and prediction market data
- Multi-currency support (USD, EUR, GBP)
- Portfolio management and asset tracking
- User authentication and account management
- Market data caching and response optimization

## Architecture

Value Visuals maintains independent services for application
delivery, API processing and market data ingestion.

- **Application:** Next.js front-end
- **API:** Node.js and Express
- **Market Data Engine:** Market data collection and processing
- **Database:** Cloud Firestore
- **Authentication:** Firebase Authentication
- **Infrastructure:** Docker and DigitalOcean
- **Edge Protection:** Cloudflare

## API

The API supports public market data endpoints and protected
endpoints for authenticated account and portfolio operations.

Protected endpoints require a valid Firebase ID token.

## Local Development

### Prerequisites

- Node.js 22
- npm
- Firebase project credentials
- Docker (optional)

### Installation

```bash
git clone https://github.com/value-visuals/api.valuevisuals.io.git
cd api.valuevisuals.io
npm ci
```

### Environment Configuration

Configure a local `.env` file with the required application
environment variables.

Required configuration includes:

- Firebase project and service account credentials
- Authorized CORS origins
- Application environment configuration
- External service credentials, where applicable

Firebase Admin credentials are supplied through environment
variables. Credentials must not be committed to the repository
or included in container images.

### Start Development Server

```bash
npm run dev
```

The local API is available on port `5015`.

```bash
curl http://localhost:5015/api/health
```

### Testing

```bash
npm test
```

### Dependency Security Audit

```bash
npm audit --omit=dev
```

Dependency updates should be reviewed and tested before
deployment to production.

## Docker

The API uses a multi-stage Docker build with a lightweight
Alpine-based Node.js runtime.

### Build

```bash
docker build -t valuevisuals-api .
```

### Run

```bash
docker run --rm \
  --name valuevisuals-api \
  --env-file .env \
  -p 127.0.0.1:5015:5015 \
  valuevisuals-api
```

The container runs as a non-root user and includes a health
check for monitoring application availability.

## Deployment

Container images are built and published through GitHub Actions
to DigitalOcean Container Registry.

The API is deployed through DigitalOcean App Platform.

### Branches

| Branch | Purpose |
|--------|---------|
| `test` | Development and integration testing |
| `qa` | Quality assurance and release validation |
| `main` | Production releases |

Changes are promoted through the following release process:

```text
test → qa → main
```

Container images are tagged according to their source branch.
Production deployments use the `main` image.

## Security

The API implements layered security controls across the
application, deployment infrastructure and network edge.

- HTTPS encryption
- Origin access protection
- Cloudflare web application firewall
- Explicit CORS origin configuration
- HTTP security headers
- Request body size restrictions
- API rate limiting
- Firebase token authentication
- Protected account and portfolio operations
- Encrypted production environment variables
- Non-root container execution
- Dependency vulnerability monitoring

Security configurations and credentials are maintained
separately from the public repository.

Security updates are implemented incrementally and validated
before production deployment.

## Related Projects

| Project | Repository |
|---------|------------|
| Value Visuals Application | [app.valuevisuals.io](https://github.com/value-visuals/app.valuevisuals.io) |
| Value Visuals API | [api.valuevisuals.io](https://github.com/value-visuals/api.valuevisuals.io) |
| Market Data Engine | [market-data-engine](https://github.com/value-visuals/market-data-engine) |

## Links

- [Value Visuals](https://valuevisuals.io)
- [Application](https://app.valuevisuals.io)
- [GitHub](https://github.com/value-visuals)
- [X](https://x.com/value_visuals)

---

Value Visuals — Financial Market Intelligence and Portfolio Visualization.
