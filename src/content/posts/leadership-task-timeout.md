---
title: The scheduled task that never finished
description: A scheduled task gets stuck behind 18,000 cases. The fix starts with restarting a pod and ends with a timeout.
date: 2026-02-01
draft: false
---

Customer service conversations do not stay open forever. A customer replies, an agent replies, and when neither side replies for a while, the conversation moves to another status. Closing inactive conversations keeps old cases from piling up in front of agents.

I work on a similar Kotlin service in the product. It runs several pods across 3 data centers. Only 1 data center acts as the leader at a time. Leader election chooses the leader, and the leader pod runs the scheduled tasks.

<figure>
<img src="/craft/media/leadership-three-dcs.svg" alt="Three data centers with one leader pod running scheduled tasks">
<figcaption>Three data centers, with leadership held by 1 pod at a time.</figcaption>
</figure>

The leadership work includes changing a conversation's status based on inactivity, checking whether a customer is online, checking the aux status, rebalancing conversations, assigning conversations to agents and several other tasks.

These tasks usually start and finish within a few seconds. They run in parallel with one another, but a task does not start another run of itself while its current run is still going. If Conversation Status Monitoring gets stuck, only its next run is held up. The other leadership tasks keep running.

On a rainy day, the Conversation Status Monitoring task starts but never ends. It queries the database and calls another service to close cases from customer service conversations. The call to that service takes far too long. The job waits for the response and does nothing else. I have no timeout configured for the client call or the task itself.

After 10 minutes, the job is still waiting. An alert fires because Conversation Status Monitoring has not finished. I check the logs. The task-start entry is there, but there is no task-end entry. The task is stuck. Under normal conditions, it should finish in less than a minute.

<figure>
<img src="/craft/media/leadership-task-stuck.svg" alt="A task starts, waits on a third-party service, and has no end entry after more than 10 minutes">
<figcaption>The logs show a start, but no matching end.</figcaption>
</figure>

The reason becomes clear when I look at what the job is processing. It has a backlog of around 18,000 cases, and it sends them to the other service 1 at a time. Even if each call is reasonably quick, 18,000 calls in sequence take a long time. One slow call makes the whole thing worse.

There is another bug here too. The task tries to process all 18,000 cases in one go. I solve that separately, but that is a story for another article.

I need to get the system moving again first, so I restart the leader pod.

It sounds drastic, but leader election does exactly what it is supposed to do. The pod goes away, leadership moves to another pod, and the scheduled tasks start running again.

That is the mitigation. It gets the system moving again, but it does not fix the task.

While the service runs under the new leader, I raise an MR to wrap the task executor in a timeout. I set the limit to 5 minutes. If the task is still waiting after that, the executor times out that run so the next scheduled run of Conversation Status Monitoring is not held up indefinitely.

The change is small. I put the scheduled run inside `withTimeout`:

<figure class="code-sample">

```kotlin
withTimeout(5.minutes) {
    scheduledRun()
}
```

<figcaption>The timeout wraps one scheduled run.</figcaption>
</figure>

That puts a 5-minute limit on this run. If it times out, the next scheduled run of this same task can start.

<figure>
<img src="/craft/media/leadership-task-timeout.svg" alt="A five minute timeout ends one Conversation Status Monitoring run so its next run can start">
<figcaption>One run times out. The next run of the same task can start.</figcaption>
</figure>

In this case, timing out is completely acceptable. The task does not need to finish in that run. The timeout keeps one stuck run from holding up the next run of that same task forever.

The incident leaves me with a simple rule for scheduled jobs. I give every task a timeout.

A task can be correct in every other way and still cause trouble if it waits forever for a database query or a third-party service. Even when scheduled tasks run independently, a stuck run can prevent that particular task from running again.

The timeout is 1 small change, but it gives each run a boundary. On a normal day, the task finishes quickly. On a bad day, I time it out after 5 minutes so a later run of the same task can start.

That is the part I remember from this incident. A scheduled task should never be allowed to wait forever.
