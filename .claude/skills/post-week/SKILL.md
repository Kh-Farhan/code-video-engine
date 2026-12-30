---
name: post-week
description: Schedule the week's rendered Shorts on YouTube and Instagram through the connected vidIQ account, one a day, after the user approves the full plan. Then log them as published.
argument-hint: "[start date, time and time zone, or which scripts]"
disable-model-invocation: true
---

# Post the week

Schedule the merged, voiced videos on YouTube and Instagram, one a day. vidIQ holds the schedule, so nothing has to stay running. The user's notes for this run: $ARGUMENTS

## Limits

- **Nothing is scheduled before the user has seen the whole plan and said yes to it in this conversation.** Running this command is not that yes. After a change to the plan, ask again.
- Only YouTube and Instagram. Never add another platform or account unless the user asks.
- Post only what `pnpm queue posts` puts in `out/posts.json`, with its text unchanged. If a text is wrong, fix the script through a pull request.
- vidIQ posts to YouTube and Instagram cost 0 credits. If a tool reports any cost, stop and ask.
- Never retry a post that may have gone out: check `vidiq_social_post_status` first.

## 1. Get ready

1. The vidIQ tools (`vidiq_social_account_list`, `vidiq_video_upload`, `vidiq_social_post_*`) must be available. If not, say that the vidIQ connector has to be on for this session, and stop.
2. Call `vidiq_social_account_list`. Pick the YouTube and Instagram accounts whose usernames match the handles in `metadata.config.json`. Each needs `canPublish: true`. If one is missing or cannot publish, stop and tell the user.
3. Get the latest `main`, then run `pnpm queue batch`. If videos are missing, show its character count and ask before running it with `--yes`, because that spends ElevenLabs credits. In a cloud session add `--browser-executable /opt/pw-browsers/chromium`, and run it with `NODE_USE_ENV_PROXY=1`.
4. If the videos were made in this session, send them to the user: they have to hear the voice before they approve.

## 2. Plan

1. Take the start date, time and time zone from the notes above. Ask for what is missing in one question. Do not guess a time zone.
2. Call `vidiq_social_post_list` for the planned days, with statuses `scheduled`, `submitted`, `inProgress` and `completed`. If one of these videos is there already, leave it out. If a day is taken, tell the user.
3. Run `pnpm queue posts [<slug> ...] --from <date> --at <HH:MM> --tz <Area/City>`. It refuses silent previews and unmerged scripts, makes the Instagram copy of each video (the same video with `cover.png` as its first frame), and writes `out/posts.json`.

## 3. Upload and draft

For each post in `out/posts.json`:

1. Upload two videos: `video` for YouTube and `instagram.video` for Instagram. For each, call `vidiq_video_upload` with `localFile` (its `path` and `sizeBytes`, and `video/mp4`) and the slug as `title` (add `-instagram` for that copy). Run the command it returns, which sends only that file to vidIQ's storage. Then call the tool again with the `uploadId` until it says `ready`.
2. Add the YouTube cover: call `vidiq_upload_image` with no image, send the file at `youtube.thumbnail` to the `uploadUrl` it returns (`curl -sS -X PUT --data-binary @<file> "<uploadUrl>"`), then call it again with the `transferId`. Keep the `imageId`.
3. Call `vidiq_social_post_draft_create` once, with both destinations, each with its own `media` (never the other one's video) and `publishAt` from the plan:
   - YouTube: `title`, `text` (the description), `tags` and `categoryId` from `youtube`, `thumbnailImageId` (the `imageId`), `privacyStatus: public`. It uploads as private and goes public at that time.
   - Instagram: `text` from `instagram.caption`. vidIQ has no cover field for it: Instagram takes the first frame, which is the cover in this copy.
   - The AI labels are the user's choice (`isAiGenerated` on Instagram, `containsSyntheticMedia` on YouTube). Ask once for the week, and set only what they answer.
4. Keep `postId` and `revision` for each. Fix a refused draft with `vidiq_social_post_draft_update`, never with a second draft.

## 4. Ask, then schedule

1. Show one table: day and local time, video title, YouTube and Instagram status, and any warning. Say which AI labels are set. Add that the full texts are in each `out/<slug>/upload.html`. End with one question: schedule all of these?
2. After a clear yes, call `vidiq_social_post_publish` for each with the `revision` the user saw. If they approve only some, publish only those.
3. Check each once with `vidiq_social_post_status`. Report what is scheduled and what failed, with the reason. If YouTube asks the user to verify something, give them that step.
4. The free vidIQ plan allows 3 YouTube uploads a day, counted when they are published here (the count resets at midnight Pacific). When only some destinations of a draft go out (`publicationIds`), vidIQ stops showing the publish time of the rest. So right before sending each of those, set its `publishAt` again with `vidiq_social_post_draft_update`, publish with the `revision` that returns only if it shows the right `scheduledFor`, and check that the video is private afterwards. Without a time it would go public at once.

## 5. Set the YouTube Shorts cover

`thumbnailImageId` only sets the regular thumbnail. It arrives before YouTube has processed the Short, so the vertical Shorts cover (Shorts tab, channel page) stays an automatic frame, which can give away the answer. Set it again for every uploaded video, public or still scheduled. The user's yes to the plan covers this, for these videos and `cover.png` only.

1. Wait until the videos are processed (a few minutes after the upload).
2. Use Claude in Chrome, which works in the user's own signed-in browser. If it is not connected, ask the user to connect it or to upload the covers themselves (Content, Shorts, edit, Thumbnail, Upload file).
3. Open `https://studio.youtube.com/video/<video id>/edit`. "Oops" means another account is active: open `https://studio.youtube.com/channel/<channel id>/videos/short`, use its "Switch account" button (it opens a new tab) and work in that tab. Never sign in or out.
4. Find the hidden thumbnail `file-input` and give it `out/<slug>/cover.png` with `file_upload`. Do not click "Upload file". Wait until "Uploading" is gone, look at the picture, then press Save and wait for "Changes saved". Change nothing else on the page, and leave the vidIQ suggestions alone.
5. Check the result in the Shorts list in Studio: every cover right, every scheduled date unchanged. For a public video, `https://i.ytimg.com/vi/<video id>/sardefault.jpg` is the vertical cover, and gives a 404 while none is set. Do not judge by `oar2.jpg`: it is always an automatic frame.

`vidiq_update_video_thumbnail` is the fallback. It costs 5 credits per video and needs a public image link, so ask first.

## 6. Log it

1. For each video scheduled on at least one platform, run `pnpm queue published <slug> --on <its local date>`, so no later batch posts it twice. Do not log one that failed everywhere.
2. Commit `publish-log.json` and the moved scripts on a branch and open a pull request. Running this command is the user's request for it. Say that it must be merged before the next batch.
3. Remind the user of what these tools cannot set: the pinned comment from the upload kit (once the video is out), Share to Facebook, and YouTube's audience setting ("not made for kids", which a channel default in YouTube Studio covers).

To move or cancel a scheduled post later, use `vidiq_social_post_draft_update` with `replaceScheduled: true`, only when the user asks.
