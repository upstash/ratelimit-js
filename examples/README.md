# Legacy analytics cleanup

New analytics writes set the sorted-set expiry atomically. Existing event buckets that predate this fix can have no expiry. Keep the scan restricted to the configured analytics prefix and the `events` table. For a prefix `my-ratelimit`, scan the escaped pattern `my-ratelimit:events:*`, then accept only keys whose full name matches `^my-ratelimit:events:[0-9]+$`.

Continue `SCAN` with each returned cursor until it returns `0`, using a modest `COUNT` such as `100` per page. For every candidate, confirm the Redis type is `zset`, TTL is `-1`, and the numeric timestamp is hour-aligned. A bucket is eligible only when `bucketStart + 1 hour + 90 days <= now`. Preview candidate keys and counts first. If an operator approves cleanup, repeat all checks immediately before issuing `PEXPIREAT <exact-key> 0` for that key. Apply a small page limit per run. This procedure applies only to elapsed analytics buckets and leaves rate-limit counters alone.
