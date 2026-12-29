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
3. Run `pnpm queue posts [<slug> ...] --from <date> --at <HH:MM> --tz <Area/City>`. It refuses silent previews and unmerged scripts, and writes `out/posts.json`.

## 3. Upload and draft

For each post in `out/posts.json`:

1. Call `vidiq_video_upload` with `localFile` (`path` is `video`, plus `sizeBytes`, and `video/mp4`) and the slug as `title`. Run the command it returns, which sends only that file to vidIQ's storage. Then call the tool again with the `uploadId` until it says `ready`.
2. Call `vidiq_social_post_draft_create` once, with that video as `media` and both destinations, each with `publishAt` from the plan:
   - YouTube: `title`, `text` (the description), `tags` and `categoryId` from `youtube`, `privacyStatus: public`. It uploads as private and goes public at that time.
   - Instagram: `text` from `instagram.caption`.
   - The AI labels are the user's choice (`isAiGenerated` on Instagram, `containsSyntheticMedia` on YouTube). Ask once for the week, and set only what they answer.
3. Keep `postId` and `revision` for each. Fix a refused draft with `vidiq_social_post_draft_update`, never with a second draft.

## 4. Ask, then schedule

1. Show one table: day and local time, video title, YouTube and Instagram status, and any warning. Say which AI labels are set. Add that the full texts are in each `out/<slug>/upload.html`. End with one question: schedule all of these?
2. After a clear yes, call `vidiq_social_post_publish` for each with the `revision` the user saw. If they approve only some, publish only those.
3. Check each once with `vidiq_social_post_status`. Report what is scheduled and what failed, with the reason. If YouTube asks the user to verify something, give them that step.

## 5. Log it

1. For each video scheduled on at least one platform, run `pnpm queue published <slug> --on <its local date>`, so no later batch posts it twice. Do not log one that failed everywhere.
2. Commit `publish-log.json` and the moved scripts on a branch and open a pull request. Running this command is the user's request for it. Say that it must be merged before the next batch.
3. Remind the user of what these tools cannot set: the pinned comment from the upload kit (once the video is out), the Instagram cover, Share to Facebook, and YouTube's audience setting ("not made for kids", which a channel default in YouTube Studio covers).

To move or cancel a scheduled post later, use `vidiq_social_post_draft_update` with `replaceScheduled: true`, only when the user asks.
