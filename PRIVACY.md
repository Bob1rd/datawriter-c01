# Privacy

Datawriter c.01, By CUAI is a browser extension that helps residents find the data center planned near them and write to the officials who decide. It is built by student volunteers of CU Amnesty International, the Columbia University chapter of Amnesty International.

**Datawriter sends nothing on its own.** It has no server, no account, no analytics and no advertising. Nothing you type is transmitted anywhere except in a letter you choose to send from your own email.

## What stays on your computer

These are kept in the browser's local extension storage and never leave it:

- Your name, street, town, email and phone, if you enter them for the letter signature.
- Your home ZIP, if you set one, and the ZIPs you searched recently.
- Which officials you have marked as written to, per project.
- Your preferences: language, letter tone and length, preferred mail service, and whether the panel opens full-screen.
- A copy of the tracker's public project data, cached for 30 minutes so the panel opens quickly.

Your name and contact details can be typed in the popup, beside the search box, or in the letter composer. It is one record, kept in one place.

Remove the extension and all of it is deleted. You can also clear any field in the composer.

## The website

The website is the same tool without the install. Three things differ.

- **The host sees your IP address.** Whoever serves the pages receives it, as with any website. The extension has no host. The site carries no analytics and no cookies.
- **Your details are kept in the browser's storage for the site.** They are sent nowhere. Clear the site's data in your browser to remove them.
- **A link can carry a search.** An address such as `?zip=47240&project=254` holds a ZIP code and a project id, nothing about you. The host sees the address you open.

## What it connects to

- **FracTracker Alliance's public data service** (services.arcgis.com): the project list, the victories list, and the moratoriums and restrictions that cover a project's site. For the last of these the service receives the project's coordinates, not your ZIP.
- **Esri's public map services** (server.arcgisonline.com): the map and satellite tiles of the site view. Esri receives requests for the map squares on screen. After a ZIP search the view starts wide enough to hold the center of that ZIP code and the project, then zooms in, so those requests cover the area between the two. Esri does not receive the ZIP code itself, your name or anything you type.
- **api.zippopotam.us**: a public ZIP-code lookup, used only for a ZIP code missing from the table bundled with the extension. It receives the five-digit ZIP and nothing else.

When you choose to send a letter, your browser opens Gmail, Outlook, Yahoo Mail or your desktop mail program with the letter filled in. Those services receive the letter from you, not from Datawriter. The "Open in Google Maps" and "Add a reminder to your calendar" links open Google with the project's coordinates or a reminder title, only when you click them. The petition and community group links open pages run by residents or the press, only when you click them. "Show on FracTracker's map" opens the tracker's own page.

## Permissions it asks for

- **storage**: to keep the preferences above and the cached project data on your computer.
- Access to **services.arcgis.com** (FracTracker's data) and **api.zippopotam.us** (the ZIP lookup).
- The panel's button also appears on FracTracker's tracker page at experience.arcgis.com. There it reads one thing from the page: the record number in the page address, when you select a project on the map.

## Officials' information

Names, titles, emails, phone numbers and portraits of public officials come from government websites, collected in October and November 2026 and dated in each record. Only official portraits are used; none come from news sites or social media. If you are an official and something is wrong or out of date, tell CU Amnesty International and the next build will correct it.

## Contact

CU Amnesty International, Columbia University. Contact details for the chapter will be added here before the Chrome Web Store listing goes live.
