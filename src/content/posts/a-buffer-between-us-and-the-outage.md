---
title: A buffer between us and the outage
description: We moved third-party messages through Kafka so a quiet hour in our core service didn't have to become a lost hour for our customers.
date: 2024-04-23
draft: false
---

At first, our customers could reach support through our app and website. Then we started expanding that support to the places they already spent time: WhatsApp, Viber, Telegram, LINE and KakaoTalk.

I was leading the design for that work. The first thing to understand was that a webhook isn't always one neat message. A provider can send a batch, with several events from different people packed into a single request. A batch might contain a message we support, a status update we don't, and something else that needs its own path.

We needed to validate what arrived, identify the client and sender, and then get each event to the right part of our product.

<figure>
<img src="/craft/media/support-webhook-flow-v3.svg" alt="Third-party chat platforms send webhook batches into a validation layer, then Kafka buffers full message models before the in-house service classifies and routes them">
<figcaption>Accept the batch, validate its identity, and let Kafka hold the work for the core service.</figcaption>
</figure>

One tempting design was to validate the event and call our in-house messaging service right away. It already knew how to handle messages from our app and website, so why not make the webhook endpoint hand each message straight over?

Because that would make the external delivery depend on the moment-to-moment health and capacity of the core service. If it slowed down, the webhook path would slow down with it. If it was unavailable, messages arriving from five providers would have nowhere to wait.

So I put Kafka between the webhook and the service.

The webhook layer stayed intentionally thin. It checked the client and sender identities, built our full message models, and published them to an internal Kafka topic. I chose to keep the models full at this boundary, so the consumer would have the message information it needed to make routing decisions later.

From there, the same in-house service consumed the topic and decided what to do with each kind of message. Status events and stickers could be dropped because we didn't support them. Attachments needed a separate path: they had to be uploaded into our internal storage and pass the relevant security checks before other services could use them. Text and button-response messages could move on to the normal conversation handling.

For those supported messages, we could have called the next service synchronously. Instead, the consumer published them to a second Kafka topic. That gave the next stage room to work at its own pace, based on its current load and capacity.

<strong>Then came the day we needed the buffer.</strong>

We had an issue serious enough that we had to take the complete in-house service down for about an hour. That meant the consumer and the downstream message handling couldn't do their jobs. But the webhook ingress was still receiving messages from WhatsApp, LINE, KakaoTalk, Telegram and the other channels. It validated them and wrote them to Kafka.

For that hour, the queue became the place where the work could wait.

When the service came back, it could consume the messages that had accumulated and carry on. We didn't lose a single third-party message during the outage. Customers could still reach us, even while our core service was unavailable to process their messages immediately.

<figure>
<img src="/craft/media/support-outage-buffer.svg" alt="During a one-hour outage the core service is offline, incoming chat messages accumulate safely in Kafka, and the service drains the queue after recovery">
<figcaption>The service went quiet. The messages had somewhere to wait.</figcaption>
</figure>

That day is why I still like this design. Kafka wasn't there to make the webhook handler clever. It was there to make the system less dependent on everything being healthy at exactly the same time.

When traffic comes from a service you don't control, there will be moments when your own systems are slow, busy or down. A queue gives you a boundary between receiving the work and being ready to do it. Validate what you can at the edge, keep the event safe, and let your services catch up when they can.
