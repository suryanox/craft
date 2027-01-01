---
title: In Kotlin, scope matters
description: One task's uncaught exception stopped the scheduled work in the leader pod. Here is what changed when I switched to supervisorScope.
date: 2026-03-03
draft: false
---

An alert says the scheduled work has stopped. The leader pod is still running. The setup helps explain how one failure can stop the work.

The service runs across 3 data centers. Leader election picks 1, and a pod in that data center runs the scheduled tasks. They check conversation inactivity, customer online status and aux status. They also rebalance conversations and assign them to agents. Each task runs in its own coroutine, at the same time as the others.

<figure>
<img src="/craft/media/leadership-three-dcs.svg" alt="Three data centers with one elected leader pod running scheduled tasks">
<figcaption>The elected leader pod runs these tasks.</figcaption>
</figure>

<aside class="tip">
<span><strong>What is a coroutine?</strong> A unit of work that can pause and resume. A coroutine lets the service run one task alongside other work without giving each task its own thread.</span>
</aside>

All these coroutines run inside the same coroutine scope.

<aside class="tip">
<span><strong>What is a coroutine scope?</strong> It owns the coroutines launched inside it and manages their lifetimes. Those coroutines are child jobs of the scope's Job.</span>
</aside>

Back in the logs, one task has thrown an uncaught exception.

The scope is a regular one. When a child coroutine fails with an uncaught exception, its Job fails and cancels the other children. So even though the scheduled tasks do different work and run in parallel, one exception cancels them together.

That is what the alert is telling me. The exception belongs to one task, but the regular scope takes the others down with it.

I raise an MR to change the scope to supervisorScope.

The difference is what happens when a child fails. A regular Job cancels its children when one fails. A supervisor scope keeps the other children running. If one scheduled task throws, the other tasks can continue.

<aside class="tip">
<span><strong>What changes with supervisorScope?</strong> One child can fail without cancelling its siblings. The scope still waits for its children, and cancelling the parent still cancels them all.</span>
</aside>

The code is roughly this:

```kotlin
val taskErrors = CoroutineExceptionHandler { _, error ->
    logger.error("Scheduled task failed", error)
}

supervisorScope {
    launch(taskErrors) { conversationStatusMonitoring() }
    launch(taskErrors) { customerOnlineCheck() }
    launch(taskErrors) { rebalanceConversations() }
}
```

<figure>
<img src="/craft/media/coroutine-tree.svg" alt="Text tree comparison: a regular Job cancels sibling tasks after one fails, while a SupervisorJob lets them continue">
<figcaption>What happens to the other child coroutines depends on the parent job.</figcaption>
</figure>

The handler records the failed task's exception. The supervisor keeps that failure from cancelling the other tasks. If the block passed to supervisorScope itself throws, that still cancels its children and rethrows the exception. Cancelling the parent still cancels them too. [Kotlin's coroutine docs](https://kotlinlang.org/api/kotlinx.coroutines/kotlinx-coroutines-core/kotlinx.coroutines/supervisor-scope.html) cover these cases.

These tasks share a leader, but they do not depend on one another to succeed. After the change, one can fail and the others keep going.

That is the fix. The scope decides whether one task's failure stays with that task or takes its siblings down too.
