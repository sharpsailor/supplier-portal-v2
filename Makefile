DC=docker compose

.PHONY: help dev up dev-down logs dev-bash-backend db-shell-dev test clean

# Default target - show help
help:
	@echo "Supplier Portal - Available Commands"
	@echo "===================================="
	@echo ""
	@echo "Development:"
	@echo "  make dev              - Start the system and show its logs"
	@echo "  make up               - Start in the background, wait until healthy"
	@echo "  make dev-down         - Stop the system (data is kept)"
	@echo "  make logs             - Follow the logs"
	@echo "  make dev-bash-backend - Open shell in the API container"
	@echo ""
	@echo "Database:"
	@echo "  make db-shell-dev     - Open the MongoDB shell"
	@echo ""
	@echo "Other:"
	@echo "  make test             - Type check and run the tests"
	@echo "  make clean            - Stop and DELETE this project's data and uploads"

# Development commands
dev:
	@echo "Starting development environment..."
	@$(DC) up --build

up:
	@$(DC) up --build -d --wait

dev-down:
	@echo "Stopping development environment..."
	@$(DC) down

logs:
	@$(DC) logs -f

dev-bash-backend:
	@$(DC) exec api /bin/sh

# Database commands
db-shell-dev:
	@$(DC) exec mongo mongosh supplier_portal

# Tests use their own database inside the compose MongoDB
test:
	@$(DC) up -d --wait mongo
	@cd api && npm ci && npm run build && npm test
	@docker build -q --target test -t supplier-portal-docs-test docs-service
	@docker run --rm supplier-portal-docs-test

# Removes only this project's containers and volumes
clean:
	@$(DC) down -v
