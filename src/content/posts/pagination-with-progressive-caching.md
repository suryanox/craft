---
title: Pagination with progressive caching
description: A filtered GET query can match millions of rows, and caching them all falls apart fast. The fix is pausing the reader, not storing the table.
date: 2021-09-01
draft: false
---

I thought we were done with slow APIs.

In [the last post](/craft/process-caching-in-production/), we fixed our sluggish `POST` and `PATCH` endpoints by keeping warmed-up pipelines in memory. That takes care of sending data in. Then my next assignment arrives, and it's about getting data out.

Customers want `GET` endpoints sitting directly on top of their data sources, starting with database tables. Picture `/Products`, with filters like `Price` and `Manufacturer`. Behind it is a table with more than 5 million products, and vendors keep adding new ones every day.

One filter can still match 2 million of them. The caller wants the first 100.

So what do we do with the other 1,999,900?

We can't send them all back in one response. That drains the network, the server and whoever is calling the API. We need pagination, splitting the results into pages like a book. The question is where the unread pages wait until someone asks for them.

<strong>So what's the obvious approach?</strong>

The first idea most of us reach for is pretty simple. Translate the API request and its filters into a database query, push it down, read all the matching rows, keep them in a cache, and slice out one page per request.

It sounds clean until you picture the numbers.

Say a query matches 2 million rows. Do we really want to store `2 million - pageSize` rows in memory just so the next page is ready? Worse, the first request still has to load all 2 million records before sending back the first 100. And then comes the question nobody wants to answer: when do we invalidate a cache holding that much data?

<figure>
<img src="/craft/media/pagination-before.svg" alt="A GET request triggering a 2 million row query that fills the memory cache with 1,999,900 leftover rows">
<figcaption>Loading everything upfront just to return one page.</figcaption>
</figure>

Pushdown cursor pagination in SQL is another option, of course. But now you're writing and maintaining more complex queries for every schema you want to expose, and our product has to sit in front of tables we don't design ourselves.

<strong>Then I think of a naan oven</strong>

Picture someone buying naan from a small restaurant down the street. There are two people working by the oven. One keeps shaping the dough. The other puts a naan into the oven only when an order comes in, serves it, waits a few seconds in case another order arrives, and leans back if nobody asks.

Work on demand. Pause for a while. Dispose otherwise.

That's the whole idea. Why load 2 million rows when the caller only asked for one page? We already have a reader sitting open on the database, pointing at the exact row where the last page ended.

<figure>
<img src="/craft/media/pagination-oven.svg" alt="Illustrated four-step tandoor naan oven scene mapped directly to progressive caching: shape dough to open reader, bake on order to read page, wait a few seconds to pause in cache, and lean back to dispose after 8 seconds">
<figcaption>Bake only what's ordered, wait a little, then let it go.</figcaption>
</figure>

<strong>Caching the reader, not the rows</strong>

We call it progressive caching.

Instead of storing millions of rows, our cache stores the paused `IReader`. The key is a `Guid`, which goes right back to the caller as the `Cursor` for the next page.

<aside class="tip">
<span><strong>What is cursor pagination?</strong> Instead of asking for "page 4," the caller passes back a token from the previous response saying "continue from where you left off." It's fast and predictable, though it only walks forward.</span>
</aside>

The cache itself is an LRU cache, paired with a timer that ticks every 8 seconds (and can be configured). On each tick, it disposes the least recently used readers so we aren't holding database connections open longer than we should.

<aside class="tip">
<span><strong>What is an LRU cache?</strong> Least Recently Used. When it's time to make room or clean up, the item nobody has touched in the longest time goes first.</span>
</aside>

The interface for the whole thing fits in a few lines of C#.

<figure>

```csharp
public interface ICache
{
    void Add(Guid key, IReader reader);
    IReader Get(Guid key);
    void DisposeUnwanted();
}
```

<figcaption>Store the paused reader by GUID, fetch it back, and clean up the idle ones.</figcaption>
</figure>

<strong>Walking through two requests</strong>

Say the first request comes in:

<figure>

```text
GET https://localhost:9261/Products?Price=100&Manufacturer=HP
```

<figcaption>The first call arrives with filters, and no cursor yet.</figcaption>
</figure>

We map the API filters to a SQL query:

<figure>

```sql
SELECT id, name, sku, price, manufacturer, stock
FROM products
WHERE Price = 100 AND Manufacturer LIKE 'HP'
```

<figcaption>The query sent to the database.</figcaption>
</figure>

Then we execute it, read rows until we hit the page `limit`, pause the reader, generate a `Guid`, and put that reader in the cache. The `Guid` goes back in the JSON response body as the cursor for the next page.

When the next request arrives, it carries that cursor:

<figure>

```text
GET https://localhost:9261/Products?Price=100&Manufacturer=HP&Cursor=GUID
```

<figcaption>Subsequent calls bring the cursor back.</figcaption>
</figure>

This time we don't hit the database with a fresh query at all. We look up the paused reader by `Cursor`, resume it, read the next `limit` rows, pause it again under a fresh `Guid`, and return it.

<figure>
<img src="/craft/media/pagination-flow.svg" alt="Animated lifecycle of progressive caching: query database, read limit, pause with GUID, respond, resume on next cursor, and dispose idle readers every 8 seconds">
<figcaption>Read a page, pause the reader, resume on the next cursor, dispose when idle.</figcaption>
</figure>

Every page costs `O(limit)`, where `limit` is the size of the page. Whether the table has 5,000 rows or 5 million, reading one page does the same amount of work.

<strong>Where it shines, and where it stops</strong>

Just like caching full pipelines, we have to ask what happens when the service runs across multiple machines. Since the paused reader lives in memory on the node that opened it, we lean on [sticky sessions](https://nginx.org/en/docs/http/ngx_http_upstream_module.html#sticky) at the load balancer so the next request with the same cursor lands back on the same server.

The nice surprise is how well the model stretches beyond SQL. It works across different database table schemas without caring much about their structure. And it fits files and documents too, as long as we put a separate expression processor in front of them for the `WHERE` clause, since you can't push a query down into a plain file.

There is one honest trade-off. You can't go backwards to previous pages. Then again, that's true of cursor pagination by definition.

<figure>
<img src="/craft/media/pagination-tradeoffs.svg" alt="Comparison table of caching all rows versus progressive caching across first request, memory, next page, cleanup, and previous page">
<figcaption>What we gain, and the one thing we give up.</figcaption>
</figure>

<strong>And it works</strong>

The first response comes back fast, memory stays small, and there's no need to invent tricky cursor-pushdown SQL for every table and schema. Most of the alternatives I saw people wrestling with brought lazy loading or heavy third-party layers into a problem that didn't need them.

It feels like a sequel to the process cache we built for our pipelines. Once again, the trick isn't caching more data. It's keeping the right piece of work paused just long enough to meet the next request.
