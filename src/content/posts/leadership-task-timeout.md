---
title: The task that blocked leadership
description: A scheduled task gets stuck behind 18,000 cases. The fix starts with restarting a pod and ends with a timeout.
date: 2026-02-01
draft: false
---

Customer service conversations do not stay open forever. A customer replies, an agent replies, and when neither side replies for a while, the conversation moves to another status. Closing inactive conversations keeps old cases from piling up in front of agents.

We have a similar service in our product. It is written in Kotlin, and the setup looks something like this. It runs several pods across 3 data centers, but only 1 data center acts as the leader at a time. Leader election chooses the leader, and the leader pod runs the scheduled tasks.

<figure>
<img src="/craft/media/leadership-three-dcs.svg" alt="Three data centers with one leader pod running scheduled tasks">
<figcaption>Three data centers, with leadership held by 1 pod at a time.</figcaption>
</figure>

The leadership work includes changing a conversation's status based on inactivity, checking whether a customer is online, checking the aux status, rebalancing conversations, assigning conversations to agents and several other tasks.

These tasks usually start and finish within a few seconds. In Kotlin, we run them sequentially, one after another. That is where the problem begins. If 1 task gets stuck, every task behind it has to wait.

On a rainy day, the Conversation Status Monitoring task starts but never ends. It queries the database and calls another service to close cases from customer service conversations. The call to that service takes far too long. The job waits for the response and does nothing else. We have no timeout on either the client call or the task itself.

After 10 minutes, the job is still waiting. We get an alert because the other tasks have not started. Normally, these tasks run within seconds of one another. I check the logs. The task-start entry is there, but there is no task-end entry. The task is stuck. Under normal conditions, it should finish in less than a minute.

<figure>
<img src="/craft/media/leadership-task-stuck.svg" alt="A task starts, waits on a third-party service, and has no end entry after more than 10 minutes">
<figcaption>The logs show a start, but no matching end.</figcaption>
</figure>

The reason becomes clear when I look at what the job is processing. It has a backlog of around 18,000 cases, and it sends them to the other service 1 at a time. Even if each call is reasonably quick, 18,000 calls in sequence take a long time. One slow call makes the whole thing worse.

There is another bug here too. The task tries to process all 18,000 cases in one go. I solve that separately, but that is a story for another article.

I need to get the system moving again first, so I restart the leader pod.

It sounds drastic, but leader election does exactly what it is supposed to do. The pod goes away, leadership moves to another pod, and the scheduled tasks start running again.

That is the mitigation. It gets the system moving again, but it does not fix the task.

While the service runs under the new leader, I raise an MR to wrap the task executor in a timeout. We set the limit to 5 minutes. If the task is still waiting after that, the executor times it out and moves on to the next task.

<figure>
<img src="/craft/media/leadership-task-timeout.svg" alt="A five minute executor timeout lets the next scheduled task run">
<figcaption>The timeout gives each task a boundary.</figcaption>
</figure>

In this case, timing out is completely acceptable. The task does not need to finish in that run. What it cannot do is block every leadership task behind it.

The incident leaves me with a simple rule for scheduled jobs. Always give them a timeout.

A task can be correct in every other way and still cause trouble if it waits forever for a database query or a third-party service. If scheduled tasks run one after another, a stuck task does not only affect itself. It holds up everything that comes after it.

The timeout is 1 small change, but it gives the task executor a boundary. On a normal day, the task finishes quickly. On a bad day, the executor times it out after 5 minutes and gives the rest of the system a chance to carry on.

That is the part I remember from this incident. A scheduled task should never be allowed to wait forever.
