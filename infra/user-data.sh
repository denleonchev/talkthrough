#!/bin/bash
# Runs once, on first boot. The network can drop while the Elastic IP attaches, so retry.
set -u
export DEBIAN_FRONTEND=noninteractive

until apt-get update && apt-get install -y docker.io docker-compose-v2 git; do
  sleep 5
done

until git clone https://github.com/denleonchev/talkthrough.git /opt/talkthrough; do
  sleep 5
done
