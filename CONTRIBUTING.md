# Working on Overlay

main is the live site. Every push to main builds and deploys through Cloudflare.

Make changes on a branch and open a pull request. Merging it deploys.

Cloudflare runs the model tests before building. If a test fails, nothing deploys and the live site keeps the last good version. Run the full checks locally first (see the README).

Secrets live in Cloudflare only. Never commit keys or passwords.
