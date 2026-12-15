VPS deployment preparation

Target server
- Ubuntu 24.04 or Debian 12
- 2 vCPU, 4 GB RAM, 30 GB SSD minimum
- Docker Engine and Docker Compose plugin
- SSH access for the deployment user

Files to transfer
- The prepared zoom-pro-vps-* directory
- The matching zoom-pro-db-*.sql dump
- A production .env created from .env.production.example

Required .env values
- POSTGRES_DB
- POSTGRES_USER
- POSTGRES_PASSWORD
- JWT_SECRET
- CORS_ORIGIN=https://www.zoom-pro.app,https://api.zoom-pro.app
- HTTP_PORT=80
- VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
- CLOUDFLARE_TUNNEL_TOKEN

Do not commit or send .env through chat. Create it directly on the VPS with restricted permissions.

Initial server commands

  sudo mkdir -p /opt/zoom-pro
  sudo chown -R "$USER":"$USER" /opt/zoom-pro
  cd /opt/zoom-pro
  # copy project files here
  chmod +x deploy/vps/deploy.sh
  chmod 600 .env
  ./deploy/vps/deploy.sh /opt/zoom-pro/zoom-pro-db.sql

The deployment script validates Compose, starts PostgreSQL, restores the dump, runs the idempotent migrator, builds the services, and verifies backend health.

Persistence
- PostgreSQL uses the configured Docker volume.
- The database is not published to the public internet.
- Docker restart policies keep services running after reboot.
- Enable Docker at boot: sudo systemctl enable --now docker

After deployment verify:
  docker compose -f docker-compose.prod.yml -p zoom-pro ps
  curl -fsS https://www.zoom-pro.app
  curl -fsS https://api.zoom-pro.app/health
