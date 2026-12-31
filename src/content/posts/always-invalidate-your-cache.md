---
title: Always invalidate your cache
description: Image OCR handled a few dozen images a day, but its CPU sat at 90%. A cache that never expired had a lot to do with it.
date: 2025-07-25
draft: false
---

I have a habit of checking the saturation matrix for our services. It is one of those small routines that can turn up a problem nobody has filed a ticket for.

One day, I was looking at image OCR. It is a Python service that reads text from images so we can translate that text later in our product. The traffic was tiny, around 50 to 100 images a day. But the service was sitting at 90% CPU, all the time.

That number didn't make sense. The service was barely getting used. So I started digging.

<figure>
<img src="/craft/media/ocr-reader-cache.svg" alt="A rare Japanese image creates an EasyOCR reader that remains in the pod's memory after the request, while CPU stays near 90 percent">
<figcaption>One rare request could leave its reader behind for the life of the pod.</figcaption>
</figure>

The saturation view showed the same story across the pods: CPU hovering around 90%, even though the request volume was low. After the TTL change, the lines dropped as idle readers expired. I didn't save exact post-change readings, so this chart shows the shape of the change rather than a measured before-and-after benchmark.

<figure>
<img src="/craft/media/ocr-cpu-trend.svg" alt="Illustrative line chart: CPU is near 90 percent across three pods before the TTL change, then falls after idle readers begin expiring">
<figcaption>Across pods, the sustained CPU eased after idle readers could expire. The post-fix values are illustrative.</figcaption>
</figure>

The service uses EasyOCR. To avoid recreating its readers for every image, it keeps them in an in-memory cache. That part made sense. Creating a reader is expensive, so reusing one can save work.

The problem was what happened after the request. The cache had no expiry. It held on to each reader forever, or at least until the pod went away.

Say a Japanese image arrived once in a day. The service would create a Japanese reader, use it for that image, and keep it around in memory long after the request was done. More languages meant more readers. Even when those languages were hardly used, their readers stuck around.

<strong>The request was rare. The memory wasn't.</strong>

This was the part I hadn't expected to find. A cache is easy to think of as an optimization that saves work. But every cached object also has a cost: memory, CPU, and time spent keeping it alive. A cache with no way to let go can turn a rare request into a permanent resident.

I fixed it by adding a time to live. When a reader sits unused past that window, the cache evicts it. A language that appears now and then can still benefit from reuse while it's active, but it doesn't occupy the pod forever just because it appeared once.

<figure>
<img src="/craft/media/ocr-reader-ttl.svg" alt="A reader is reused while requests arrive, then evicted after a quiet period so the pod can release its resources">
<figcaption>Reuse while it's warm. Let it go when it goes quiet.</figcaption>
</figure>

The fix was small. Finding it came from paying attention to a metric that didn't match the traffic.

Since then, I try to remember that caching is only half the job. You have to decide when an entry is no longer useful, and make sure it actually leaves. Always invalidate your cache.
