FROM node:26-bookworm-slim
WORKDIR /app
COPY scripts/adms-receiver.mjs scripts/biometric-*.mjs ./scripts/
COPY lib/biometric-name-sync.mjs lib/biometric-remote-enrollment.mjs lib/biometric-template-vault.mjs ./lib/
COPY deploy/cloud-adms/start.mjs ./deploy/cloud-adms/start.mjs
COPY --chmod=755 deploy/cloud-adms/entrypoint.sh /usr/local/bin/adms-cloud-test
ENV NODE_ENV=production PORT=8081 ADMS_DATA_DIR=/var/lib/adms
EXPOSE 8081
ENTRYPOINT ["adms-cloud-test"]
