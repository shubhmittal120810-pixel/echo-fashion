# ÉCHO — Launch & Publicity Kit

Everything below is ready to copy, paste and post. Replace `[LIVE LINK]` with the public URL shown in the launch message or run `scripts/public-url.txt` (if present).

Brand facts to keep consistent:
- Name: **ÉCHO** (with the accent aigu on É)
- Tagline: **Wear your own story.**
- Status: **Coming soon / Stay tuned** — Chapter 01
- Handle: **@écho.fashion.india** · https://www.instagram.com/echo.fashion.india/
- Positioning: a new Indian fashion house in the making; personal, considered, timeless
- Do **not** invent a launch date, price, founder name, store address or phone number

---

## 1. One-tap sharing

**WhatsApp (replace `[LIVE LINK]`):**

```
ÉCHO — Wear Your Own Story. A new Indian fashion house is coming soon. Step inside the first invitation and join the Chapter 01 list: [LIVE LINK]
```

WhatsApp click-to-share: `https://wa.me/?text=ÉCHO%20—%20Wear%20Your%20Own%20Story.%20A%20new%20Indian%20fashion%20house%20is%20coming%20soon.%20Step%20inside%20the%20first%20invitation%20and%20join%20the%20Chapter%2001%20list%3A%20[LIVE LINK]`

**Instagram / Facebook story sticker:** paste `[LIVE LINK]` into the Link sticker; use `publicity/share-card.jpg` (1200×630) or `publicity/echo-poster.jpg` as the story background.

**QR code:** the `cloudflared` terminal prints a QR code for the live link; screenshot it for stories and print invites.

---

## 2. Instagram caption — launch post

```
Some stories begin with a stitch. Ours begins with you.

ÉCHO is a new Indian fashion house in the making — a place where every silhouette starts with the person wearing it, never with a trend.

Wear your own story.
Chapter 01 is coming soon.

Step inside the first invitation and join the Chapter 01 list — link in bio.
@écho.fashion.india

#ÉCHO #WearYourOwnStory #ComingSoon #IndianFashion #MadeInIndia #NewLabel #FashionHouse #StayTuned #Chapter01
```

Shorter alternative:

```
Wear your own story. ÉCHO — a new Indian fashion house — is coming soon. Step inside the invitation. Link in bio. @écho.fashion.india
```

---

## 3. Instagram bio (once the link is live)

```
ÉCHO — Wear Your Own Story.
A new Indian fashion house in the making.
Chapter 01 · Coming soon.
↓ Join the first chapter list
```

Add the live URL as the single link. Profile name: `ÉCHO | Wear Your Own Story`.

---

## 4. Instagram Story sequence (3 slides)

1. **Poster slide:** the supplied black-and-white ÉCHO poster. Text sticker: “Something is taking shape.”
2. **Brand line:** black background, gold italic: “Wear your own story.” Small sticker: “A new Indian fashion house · Coming soon.”
3. **CTA slide:** “Be first to see Chapter 01.” Link sticker → `[LIVE LINK]`. Add a poll: “Are you on the list yet?” Yes / Joining now.

Use the link sticker on every slide so people can enter the site in one tap.

---

## 5. WhatsApp / DM broadcast

```
Hi! We're building something new — ÉCHO, an Indian fashion house that believes what you wear should tell your story, not someone else's. Chapter 01 is coming soon. Have a first look and add your name to the first invitation list: [LIVE LINK]
```

Short version for close friends and family:

```
Thought you'd like to see this first — ÉCHO is almost here. Wear your own story. [LIVE LINK]
```

---

## 6. Instagram DM auto-reply (when people ask “when?”)

```
Hi, thank you for reaching out! ÉCHO is a new Indian fashion house and Chapter 01 is coming soon. The first invitation will go to our Chapter 01 list first — you can join here: [LIVE LINK] Until then, stay tuned at @écho.fashion.india.
```

No date is promised — only “coming soon” and “first word when the first invitation is ready”.

---

## 7. Hashtag set

Primary: `#ÉCHO #WearYourOwnStory #ComingSoon #Chapter01 #StayTuned`
Indian fashion / launch: `#IndianFashion #IndianFashionHouse #NewLabel #FashionLabelIndia #MadeInIndia #Atelier #SlowFashion #PersonalStyle #WearYourStory`
Keep 8–15, mixing broad and niche; avoid irrelevant trending tags.

---

## 8. Outreach checklist

- [ ] Publish the live link (Cloudflare tunnel or deployed host) and check the link preview in WhatsApp before sharing — it should show the gold-and-black **ÉCHO — Wear Your Own Story** share card.
- [ ] Put the live link in the Instagram bio.
- [ ] Share the launch post + story sequence to your own profile and close friends.
- [ ] Send the WhatsApp broadcast in small batches (not one giant forward list) and ask a few friends to reshare.
- [ ] DM 10–20 fashion-curious friends / micro-creators with a personal note (not just a link).
- [ ] Ask early supporters to join the Chapter 01 list and share the site with one person.
- [ ] Pin the launch post; save Story slide 3 as a Highlight titled **Chapter 01**.
- [ ] Reply to every DM and comment within the day; direct people to the list.
- [ ] Export the waitlist regularly: `npm run export:waitlist`.
- [ ] When the launch URL is permanent, update the bio link, Google Search Console / Bing (submit `sitemap.xml`) and the Instagram bio.

---

## 9. What to expect from the site

- Every visitor sees the supplied poster full-screen first, then taps **Step inside**.
- The site has a dark editorial hero, the “House” story, three ethos promises, and a “First Chapter” section with the email list and share buttons.
- Typing a valid email shows a success state; duplicate emails are accepted politely; invalid emails show an inline error.
- The waitlist stores to `data/waitlist.json` on the server. No automatic emails are sent; contact happens via the list when the first invitation is ready and via Instagram DMs.

---

## 10. Files you can post directly

| File | Use |
| --- | --- |
| `publicity/echo-poster.jpg` | Original supplied poster — feed post / story / WhatsApp |
| `publicity/share-card.jpg` | 1200×630 branded link-preview card — stories, banners, DM |
| `publicity/og-cover.jpg` | Alias of the share card (site OG image) |
| `publicity/launch-kit.md` | This document |
