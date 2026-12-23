#!/usr/bin/env bash
set -euo pipefail

# All connection values come from Actions secrets/variables, never YAML string
# interpolation into shell code. No passwords or bearer sessions are logged.
for key in HOSTINGER_SSH_HOST HOSTINGER_SSH_USER HOSTINGER_DEPLOY_PATH HOSTINGER_APP_URL HOSTINGER_SSH_KEY_FILE HOSTINGER_KNOWN_HOSTS_FILE GITHUB_SHA; do
  if [[ -z "${!key:-}" ]]; then echo "Missing required deployment setting: $key" >&2; exit 1; fi
done
port="${HOSTINGER_SSH_PORT:-65002}"
public_path="${HOSTINGER_PUBLIC_PATH:-$HOSTINGER_DEPLOY_PATH/public_html}"
php_binary="${HOSTINGER_PHP_BINARY:-php}"
# Minutes to wait for live rounds to finish before giving up (0 = fail at once, as before).
wait_minutes="${HOSTINGER_DEPLOY_WAIT_MINUTES:-30}"
# A manual "cancel rounds" run voids every round in progress instead of waiting (no points change).
cancel_flag=''
case "${HOSTINGER_CANCEL_ROUNDS:-false}" in
  true) cancel_flag=' --cancel-rounds'; echo 'Forced deployment: rounds in progress will be cancelled. No points change.' ;;
  false|'') ;;
  *) echo 'HOSTINGER_CANCEL_ROUNDS must be true or false.' >&2; exit 1 ;;
esac
[[ "$port" =~ ^[0-9]{1,5}$ ]] && ((10#$port >= 1 && 10#$port <= 65535)) || { echo 'Invalid SSH port.' >&2; exit 1; }
[[ "$HOSTINGER_SSH_HOST" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || { echo 'Invalid SSH host.' >&2; exit 1; }
[[ "$HOSTINGER_SSH_USER" =~ ^[A-Za-z0-9_][A-Za-z0-9_-]*$ ]] || { echo 'Invalid SSH username.' >&2; exit 1; }
[[ "$HOSTINGER_DEPLOY_PATH" =~ ^/home/[A-Za-z0-9_./-]+$ && "$HOSTINGER_DEPLOY_PATH" != *'..'* && "$HOSTINGER_DEPLOY_PATH" != */public_html* && "$HOSTINGER_DEPLOY_PATH" != */ ]] || { echo 'Set the private absolute site path above public_html, without a trailing slash.' >&2; exit 1; }
[[ "$public_path" =~ ^/home/[A-Za-z0-9_./-]+$ && "$public_path" != *'..'* && "$public_path" != */ ]] || { echo 'Invalid public document root.' >&2; exit 1; }
[[ "$HOSTINGER_APP_URL" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || { echo 'Set an exact HTTPS origin, without a trailing slash or path.' >&2; exit 1; }
[[ "$php_binary" =~ ^[A-Za-z0-9_./-]+$ && "$php_binary" != *'..'* && "$php_binary" != -* ]] || { echo 'Invalid PHP CLI executable.' >&2; exit 1; }
[[ "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid commit SHA.' >&2; exit 1; }
[[ "$wait_minutes" =~ ^[0-9]{1,2}$ ]] && ((10#$wait_minutes <= 60)) || { echo 'HOSTINGER_DEPLOY_WAIT_MINUTES must be 0-60.' >&2; exit 1; }
[[ -s "$HOSTINGER_SSH_KEY_FILE" && -s "$HOSTINGER_KNOWN_HOSTS_FILE" && -f dist/m-rummy-release.tar.gz ]] || { echo 'SSH key, verified host keys, and release archive are required.' >&2; exit 1; }

ssh_options=(-F /dev/null -i "$HOSTINGER_SSH_KEY_FILE" -o "UserKnownHostsFile=$HOSTINGER_KNOWN_HOSTS_FILE" -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20)
destination="$HOSTINGER_SSH_USER@$HOSTINGER_SSH_HOST"
stage="$HOSTINGER_DEPLOY_PATH/.rummy-staging/$GITHUB_SHA"
ssh "${ssh_options[@]}" -p "$port" "$destination" "umask 077; mkdir -p -- '$stage'"
scp "${ssh_options[@]}" -P "$port" dist/m-rummy-release.tar.gz "$destination:$stage/release.tar.gz"
ssh "${ssh_options[@]}" -p "$port" "$destination" "tar -xzf '$stage/release.tar.gz' -C '$stage'"
# The installer exits 75 while a round is live (changed in the last five minutes). Wait for it to
# finish instead of failing the deployment; nothing has been changed on the server at that point.
for ((attempt = 0; ; attempt++)); do
  status=0
  ssh "${ssh_options[@]}" -p "$port" "$destination" "'$php_binary' '$stage/install.php'$cancel_flag '$HOSTINGER_DEPLOY_PATH' '$stage' '$HOSTINGER_APP_URL' '$GITHUB_SHA' '$public_path'" || status=$?
  ((status == 0)) && break
  if ((status == 75 && attempt < 10#$wait_minutes)); then
    echo "Waiting for live rounds to finish before installing (minute $((attempt + 1)) of $((10#$wait_minutes)))."
    sleep 60
    continue
  fi
  ((status == 75)) && echo "Live rounds were still playing after $((10#$wait_minutes)) minutes. Nothing was changed; rerun the deployment later." >&2
  exit "$status"
done

# Do not print the response: /api/session includes browser credentials.
response_file="$(mktemp)"
trap 'rm -f -- "$response_file"' EXIT
curl --silent --show-error --fail --proto '=https' --tlsv1.2 --max-time 30 --retry 3 --retry-delay 2 \
  "$HOSTINGER_APP_URL/api/session?deployment=$GITHUB_SHA" -o "$response_file" || { echo "HTTPS API check failed. Verify subdomain DNS, document root, and rewrite rules. Code is already installed." >&2; exit 1; }
python3 -c 'import json,sys; d=json.load(sys.stdin); assert isinstance(d.get("id"),str) and isinstance(d.get("csrf"),str) and "account" in d, "Unexpected application response"; print("Hostinger HTTPS/API smoke check passed.")' < "$response_file"
ssh "${ssh_options[@]}" -p "$port" "$destination" "rm -rf -- '$stage'"

