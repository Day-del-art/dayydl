# DAYYDL — deploy guide

Static pixel-art landing page + TikTok/Instagram downloader frontend.
Pure HTML/CSS/JS, with one optional PHP file for CORS fallback.

## Files

```
index.html          Home page (hero, features, how it works, FAQ, downloader form)
contact.html         Contact page (static form via FormSubmit + direct emails)
terms.html            Terms of Service
privacy.html          Privacy Policy
404.html               Not-found page
style.css                Shared styles (theming, world background, all pages)
script.js                 Shared behavior (day/night engine, nav, parallax, stars)
download.js                 Index-only: calls the TikTok/Instagram API and renders results
api/proxy.php                 Optional same-origin proxy, used only if a direct browser
                                fetch to the API is blocked by CORS
robots.txt, sitemap.xml            SEO basics, already point at dayydl.zone.id
```

## 1. Point the domain at the server

DNS for **dayydl.zone.id** → A record → **194.195.249.44**

| Type | Host | Value            | TTL  |
|------|------|-------------------|------|
| A    | @    | 194.195.249.44    | 3600 |
| A    | www  | 194.195.249.44    | 3600 |

DNS propagation can take anywhere from a few minutes to a few hours.

## 2. Upload the site

Copy the whole folder to your web root, e.g. with `rsync` or `scp`:

```bash
scp -r dayydl/* root@194.195.249.44:/var/www/dayydl.zone.id/
```

## 3. Web server config

**Nginx** (typical):

```nginx
server {
    listen 80;
    server_name dayydl.zone.id www.dayydl.zone.id;
    root /var/www/dayydl.zone.id;
    index index.html;

    error_page 404 /404.html;

    location / {
        try_files $uri $uri.html $uri/ =404;
    }

    # only needed if you're using the optional CORS proxy
    location /api/ {
        try_files $uri =404;
        fastcgi_pass unix:/run/php/php8.2-fpm.sock; # adjust to your PHP-FPM socket
        fastcgi_index proxy.php;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
    }
}
```

Then get HTTPS with Let's Encrypt:

```bash
sudo certbot --nginx -d dayydl.zone.id -d www.dayydl.zone.id
```

**Apache** works too — just drop the files in your vhost's document root;
`api/proxy.php` will run automatically if `mod_php` is enabled.

If you don't have PHP available at all, that's fine — just delete the
`api/` folder. The site works without it; you'll only lose the automatic
CORS fallback (see below).

## 4. About the downloader API

`download.js` calls:

- `GET https://api.ikyyxd.my.id/download/tiktokkv2?url=<encoded TikTok URL>`
- `GET https://api.ikyyxd.my.id/download/instagram?apikey=kyzz&query=<encoded Instagram URL>`

It parses the JSON response generically (walks the whole object looking
for media/thumbnail/title fields), since the exact response shape wasn't
documented. **Once the site is live, paste a real link and check the
browser DevTools → Network tab** to confirm the JSON shape matches what's
being picked up. If a field isn't showing up correctly, the key-matching
regexes near the top of `download.js` (`MEDIA_KEY`, `THUMB_KEY`, `TITLE_KEY`,
`AUTHOR_KEY`) are the place to adjust.

**CORS:** browsers block cross-origin `fetch()` calls unless the target
API sends an `Access-Control-Allow-Origin` header. If `api.ikyyxd.my.id`
doesn't send one, direct requests from `dayydl.zone.id` will fail —
`download.js` automatically retries once through `api/proxy.php` in that
case, which makes the request server-side instead (no CORS restrictions
apply server-to-server). No action needed as long as `api/proxy.php` is
deployed and PHP is available.

**API key:** the Instagram endpoint's `apikey=kyzz` is hard-coded in
`download.js`. If you rotate keys later, update it there.

## 5. Before going fully live

- [ ] Replace the placeholder emails in `contact.html` / `terms.html` /
      `privacy.html` (`contact@`, `support@`, `legal@dayydl.zone.id`) with
      real inboxes you control.
- [ ] Activate the FormSubmit endpoint: submit the contact form once
      after deploy and confirm the activation email FormSubmit sends.
- [ ] Test both a TikTok and an Instagram link in production to confirm
      the API response parsing (see section 4).
- [ ] Confirm HTTPS is active (padlock in the browser) before sharing the
      link publicly — required for `fetch()` to third-party HTTPS APIs to
      work reliably from an HTTPS page.
