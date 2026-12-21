#!/bin/sh
set -eu
mkdir -p /var/lib/adms
chown node:node /var/lib/adms
chmod 700 /var/lib/adms
exec runuser -u node -- node /app/deploy/cloud-adms/start.mjs
