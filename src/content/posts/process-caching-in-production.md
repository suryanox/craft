---
title: Process caching in production
description: Our new APIs take seconds to answer, and every demo shows it. The fix is a cache that keeps the worker, not the answer.
date: 2021-07-16
draft: false
---

I've been at my first company for a little over a year now. It's also my first year as a professional developer, and I've just been promoted to Software Engineer. Along with the title comes something bigger. I'm kind of leading a product, with two associate developers working alongside me.

The product is a pretty cool ETL tool. It has a designer view where you build a pipeline by plugging Northwoods [GoDiagram](https://godiagram.com/) box objects into each other, and you can see your data flow take shape as you go. You can read from many data sources, such as Excel, CSV, XML, JSON, or SQL and NoSQL databases. You can transform the data with filters, sorts and joins. And you can act on it by sending an email, running a task, executing a file or calling a REST API.

Our job is to expose ETL pipelines as REST APIs, by attaching a request object at the start and a response object at the end. Click Deploy once, and your pipeline is running on AWS, Azure, Google Cloud, on-prem or wherever you need it.

<figure>
<img src="/craft/media/pipeline-flow.svg" alt="Diagram view with a Deploy button and request, filter, PostgreSQL, email and response boxes connected in order">
<figcaption>Draw the flow, deploy it, get an endpoint.</figcaption>
</figure>

My team spends about a year building this. There are tons of details I won't go into, but we write lots of new sources, destinations, processors and pipeline designs, plus a whole deployment pipeline. And now we are ready to ship.

Except we keep hearing the same complaint from our manual QA. API responses are slow. Some take 2 seconds, some take 5, and complex flows take up to 10, even when you send just a single request. And the response time is quite consistent. It's not that the first request is slow and the rest are fast. Every `POST` takes about as long.

We also show the product to some friendly early customers. All of them enjoy what they see, but they aren't happy with the pace. And we want everyone to go wow when we release.

<strong>So where does the time go?</strong>

When a request is sent, the server looks for a flow behind that resource. It finds one, builds the pipeline, initializes every processor, handles the request, and throws the whole thing away. It's a goodwill gesture, so that any file locks, DB connections and the like are released.

<figure>
<img src="/craft/media/pipeline-before.svg" alt="Animated steps of one request: build, initialize, process, throw away">
<figcaption>Every request starts from zero.</figcaption>
</figure>

Each box in the flow is backed by a processor. One writes to SQL, one sends the email, one writes a file, and there are tons of other processors. Many are expensive to set up, and we pay for that setup on every single call.

So the idea is simple. Build the pipeline once and keep it. We call it the process cache.

Why not just cache the data, since we are calling the same flow? For `GET` requests that makes sense, and we are already caching those responses. But ETL pipelines usually get `POST`, `PATCH` and similar requests, because you want to process something, like new order events or new logs. Every request could bring something new, so a cached response doesn't help. We need to cache the processing itself.

It makes even more sense because of the nature of the product. In most cases, an ETL pipeline runs as a single instance, on a single machine. So if we keep those processors in memory on the server, we are good. Though we did have customers asking for multiple instances, and there we configure the load balancer to provide [sticky sessions](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/sticky-sessions.html).

<strong>Keeping it is the hard part</strong>

A processor that has just handled a request is not a fresh one. A file processor has moved its cursor. A database processor may be holding a lock. An email processor still has details of the last message. Reuse them as they are, and one request leaks into the next.

And I definitely don't want to sit on a lock while a pipeline waits in a cache for someone to call it again.

So we add one more step, `Reset`. It takes the pipeline back to its starting state by releasing file locks and database locks and clearing any in-memory state. The pipeline calls it after each request, and it passes the call down to every processor. Each one knows what it has to clean up.

<figure>
<img src="/craft/media/pipeline-reset.svg" alt="What reset clears for the file, database and email processors">
<figcaption>Forget the request, keep the setup.</figcaption>
</figure>

<figure>

```csharp
try {
    return pipeline.Process(request);
} finally {
    pipeline.Reset();
}
```

<figcaption>The shape of it: run, clean up, keep.</figcaption>
</figure>

<strong>What about the first request?</strong>

We notice a pattern. Most of the time, people test a flow right after they deploy it. So why wait for that first call? As soon as you deploy, we initialize the processors and put the pipeline in the cache. It's warm before you hit it.

We can't keep every pipeline forever, though. If no request comes in for 5 minutes, we release it. The next request pays for the setup again, and the ones after it are fast.

<figure>
<img src="/craft/media/pipeline-after.svg" alt="Animated life of a cached pipeline: deploy, warm, run, reset, and release when idle">
<figcaption>Warm on deploy, reset after use, release when idle.</figcaption>
</figure>

<strong>And it works</strong>

Once the pipeline is warm, requests get a response in milliseconds. It's a huge win for the product. A first request can still be slow while the pipeline warms up, and that's completely fine. Most of the time, people are okay with that.

It's also a new lesson in caching for me. I always think of a cache as a place to keep answers. This one keeps the worker, and the real job is making sure it has forgotten the last request before it meets the next one.
