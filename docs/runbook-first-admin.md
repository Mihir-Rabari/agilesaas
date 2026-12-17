# Runbook: first admin account

Admin sign-up is disabled and access needs an allowlisted, verified email with two-factor authentication. Use this runbook once per environment to create the first admin.

## Steps

1. Create the account. Sign up on the web app with the admin's email and password. The admin app shares the same user table.
2. Allowlist the email. Add it to `ADMIN_EMAILS` (comma separated, case insensitive) in the admin app environment and redeploy or restart the admin app. Optionally set `ADMIN_IP_ALLOWLIST`.
3. Confirm the account is the right one. The web app does not prove email ownership at sign-up, so anyone could have registered this address first. Ask the admin to confirm the account (name, and roughly when they created it), and run the script without `--yes` to see what it would change:

   ```sh
   DATABASE_URL=postgres://... ADMIN_EMAILS=admin@example.com pnpm bootstrap-admin admin@example.com
   ```

   It prints the target database host and name, then the account id, name and creation time, and changes nothing. If the database or the account is not the intended one, stop. If the account was registered by someone else, delete or reset it before continuing.

4. Verify the email. Run the same command with `--yes` (and `--operator <your name>` if the OS user name is not meaningful):

   ```sh
   DATABASE_URL=postgres://... ADMIN_EMAILS=admin@example.com pnpm bootstrap-admin admin@example.com --yes
   ```

   The script sets `email_verified` to true and writes an `admin.bootstrap` row to the audit log in one transaction. The row's `actor_id` is `operator:<name>` and `resource_id` is the verified user. Running it again on a verified account changes nothing and writes no new row. It fails if the user does not exist, and warns if the email is not in the `ADMIN_EMAILS` value it sees. It never grants access by itself.

5. Enroll two-factor right away. Sign in at the admin URL. When `ADMIN_REQUIRE_MFA` is on (the production default) you are sent to `/mfa-required`. Open `/security/mfa`, confirm your password, scan the QR code with an authenticator app, store the backup codes, and enter a code to finish. Do this immediately after step 4: until the admin has enrolled, anyone who knows the password can enroll their own authenticator and lock the real admin out.
6. Sign out and sign in again. The sign-in form asks for the authenticator code after the password.

## Recovery

- Lost authenticator: sign in with a backup code is not exposed in the UI yet. Clear the user's two-factor state in the database (`update "user" set two_factor_enabled = false where email = '...'` and delete their `two_factor` row), then enroll again.
- Wrong email verified: set `email_verified` back to false with SQL and remove the address from `ADMIN_EMAILS`.

Run the script from a trusted network with credentials scoped to the application database. Do not commit `DATABASE_URL` values.
