up:
	docker compose up --build -d --wait

down:
	docker compose down

# tests use their own database inside the compose MongoDB
test:
	docker compose up -d --wait mongo
	cd api && npm ci && npm run build && npm test
