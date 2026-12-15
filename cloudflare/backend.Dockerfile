FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/frontend/package.json ./apps/frontend/package.json
COPY apps/backend/package.json ./apps/backend/package.json
RUN npm ci --workspace=apps/backend --omit=dev --include-workspace-root=false --no-audit --no-fund
COPY apps/backend ./apps/backend
COPY scripts ./scripts
COPY ["001_initial_schema.sql", "002_seed_permissions.sql", "003_seed_default_module_settings.sql", "004_upgrade_legacy_in_place.sql", "005_seed_platform_superadmin.sql", "006_seed_demo_profiles_and_records.sql", "007_project_geo_and_gallery.sql", "008_invoice_automation_and_permissions.sql", "009_attendance_geo_guard_and_log_media.sql", "010_collisions_and_qr_labels.sql", "011_zoom_pro_licensing.sql", "012_monter_invoices.sql", "013_distribution_platform.sql", "014_mobile_devices.sql", "015_seed_material_catalog.sql", "016_monter_invoice_status.sql", "017_company_support_chat.sql", "018_license_requests.sql", "019_company_member_business_details.sql", "020_payment_gateway_settings.sql", "021_notifications.sql", "022_project_shifts.sql", "023_project_shift_break_policy.sql", "024_complete_modules_and_sync.sql", "./"]
ENV NODE_ENV=production
ENV PORT=5000
EXPOSE 5000
CMD ["node", "src/server.js"]
