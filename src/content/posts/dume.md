---
title: Teaching a simulated robot to walk
description: I let Qwen3-4B tune a robot's reward. The first win turns out to be mostly luck.
date: 2026-12-29
draft: false
---

I want to see if a language model can help a robot learn something it doesn't already know.

To find out, I started this little project. Initially the plan was just to give voice commands to a robot and have it walk, dance and so on.

You can run that part by cloning [the repo](https://github.com/suryanox/dume) and running `make run`, but it's the least interesting bit for this essay.

<figure>
<img src="/craft/media/g1-walking.gif" alt="The G1 robot following voice commands in MuJoCo">
<figcaption>Voice control: spoken orders turned into actions.</figcaption>
</figure>

What I want to focus on is the robot learning something it doesn't already know. The robot here is a simulated Unitree G1 in [MuJoCo](https://mujoco.org), and it can already walk, thanks to a [pretrained walking model](https://github.com/unitreerobotics/unitree_rl_gym).

So the first thing is to give it a harder task: get to the blue dot *(shown in the screenshot below)* without hitting any obstacles. There are 3 red dots on the floor, and it has 20 seconds.

<figure>
<img src="/craft/media/g1-target.png" alt="The robot, a blue target and three red obstacles">
<figcaption>The game: reach the blue target, stay off the red circles.</figcaption>
</figure>

I start with the dumbest thing one can think of: face the target and walk. It doesn't go too well. With static obstacles, it reaches the target only 6% of the time. With moving ones, it gets lucky: it walks straight and the obstacles often move out of the way, so it succeeds 34% of the time. Fair enough, a good start so far.

Now I can train a small policy with [PPO](https://arxiv.org/abs/1707.06347), using [Stable-Baselines3](https://github.com/DLR-RM/stable-baselines3).

<aside class="tip">
<span><strong>What is PPO?</strong> Learning by trial and error. The robot tries, gets a score, and slowly does more of what scores well.</span>
</aside>

It sees where the target is, how the robot is moving, its own last action, where the 3 obstacles are and where they're heading. All it gives back is 3 numbers: how fast to go forward, how fast to step sideways and how fast to turn. The walking model turns those into steps.

Training it, and then watching it move, takes two commands.

<figure>

```bash
uv run python -m dume.train.ppo outputs/ppo_moving 500000
uv run mjpython -m dume.train.watch outputs/ppo_moving
```

<figcaption>Training a policy, then watching it in the simulator.</figcaption>
</figure>

After 500k steps of training, the change is easy to see. With static obstacles, the robot now reaches the target 94% of the time, up from 6%. With moving ones, it goes from 34% to 82%, hitting an obstacle in only 4% of runs and falling in 2%. It is no longer just walking straight and hoping. It has learned to get around things that move.

Now comes the part I'm curious about. I run [Qwen3-4B](https://github.com/QwenLM/Qwen3) on my Mac and let it change the reward, one number at a time. If the retrained robot does better, the change stays. It's judged on validation runs, and the final test uses a separate set.

<aside class="tip">
<span><strong>What is a reward?</strong> The score the robot trains on. Here it's built from these numbers, shown with their starting values:<br><br>
<code>time_penalty = 0.01</code> lost for taking longer<br>
<code>reach_bonus = 10</code> won for reaching the target<br>
<code>hit_penalty = 10</code> lost for hitting an obstacle<br>
<code>near_penalty = 0</code> lost for getting close to one<br>
<code>near_distance = 0.6</code> how close counts as close<br>
<code>turn_penalty = 0</code> lost for turning<br><br>
Qwen picks a new value for one of these per round.</span>
</aside>

At first nothing stays. Every change it suggests gets rejected.

Then I start passing it the history. Every change tried so far goes into the prompt with its success, hit and timeout rates, and whether it was kept. This is the prompt:

<figure>

```text
You tune the reward of a robot that walks to a target while avoiding moving obstacles.
The goal is a higher success_rate. A run fails by hitting an obstacle, falling, or running out of time.
If timeout_rate is high, the robot is too cautious. If hit_rate is high, it is too reckless.

Best weights so far: {weights}
Their results: {result}
Every change tried so far, with its results:
{history}

Now choose a new value for {name} only.
It is the {meaning}. Allowed range: {low} to {high}. Current value: {current}.
Reply with only JSON, like {"value": <number>}
```

<figcaption>The prompt Qwen gets each round.</figcaption>
</figure>

And this is what a line of history looks like:

<figure>

```text
time_penalty=0.015: success_rate 0.72, hit_rate 0.06, timeout_rate 0.22, rejected
reach_bonus=15.0: success_rate 0.84, hit_rate 0.07, timeout_rate 0.09, kept
```

<figcaption>Two entries from the third run, as Qwen sees them.</figcaption>
</figure>

The loop decides which number is up next, going through them one by one, and Qwen only picks the new value. If it replies with something invalid or already tried, it is asked for a different one, up to 3 attempts.

On the third run, it raises `reach_bonus`, the prize for reaching the target, from 10 to 15, and that one stays.

<figure>

```text
round  change                   success  hits  timeouts  result
start  -                        78%
1      time_penalty 0.01->0.015 72%     6%    22%      rejected
2      reach_bonus  10->15      84%     7%     9%      KEPT
3      hit_penalty  10->12      72%     9%    19%      rejected
4      near_penalty 0->0.1      72%    13%    14%      rejected
5      turn_penalty 0->0.02     72%     7%    21%      rejected
```

<figcaption>The third run, on validation runs. Each new reward has to beat the best one so far.</figcaption>
</figure>

The final test jumps too, from 82% to 94%. It looks like the whole idea works.

But I've only trained with one seed.

<aside class="tip">
<span><strong>What is a seed?</strong> A number that fixes the randomness in training. Change it and the same settings give you a slightly different robot.</span>
</aside>

I train both rewards again, this time with 3 seeds each, and test them on 200 runs instead of 50.

My old reward, the same one that scored 82% earlier, now averages only 63%. Qwen's new one averages 59%, and depending on the seed it lands anywhere from 30.5% to 79.5%.

So the big jump is mostly luck, and the 82% was flattering too.

What finally moves the needle is almost embarrassingly simple: let it train twice as long. At 1M steps instead of 500k, my original reward goes from an average of 63% to 86.5%. No clever tweak, just more practice.

That also makes it a fairer moment to give Qwen one last shot: 1M steps, 5 rounds, 3 seeds for every idea. It comes back wanting the robot to hurry a bit more, by raising `time_penalty` from 0.01 to 0.015. Then both rewards sit the final test.

<figure>

```text
reward              time_penalty   final test
original            0.01           88.2%
Qwen's pick         0.015          91.5%
```

<figcaption>The last round: both trained for 1M steps with 3 seeds.</figcaption>
</figure>

For a moment it looks like Qwen has finally done it. But I've been fooled once already. At 1M steps, the original reward swings from 76.5% to 93% just by changing the seed, so a lead of 3.3 points can easily be luck. I'm not calling it a win.

So the robot does get much better, but from training longer, and I can't give the model credit for that.

I still find the idea exciting. With more freedom to tune, a better model or more to work with, the story might end differently, and I might try it on another use case. For now, this is where my robot ends up.

<figure>
<img src="/craft/media/g1-reaching-target.gif" alt="The G1 robot reaching its target around moving obstacles">
<figcaption>Where it ends up: reaching the target around moving obstacles.</figcaption>
</figure>

The code is on [GitHub](https://github.com/suryanox/dume) if you want to try it.

## The numbers

| Step | What I try | Success | What it tells me |
| --- | --- | --- | --- |
| 1 | Simple rule, moving obstacles | 34% | A rule isn't enough |
| 2 | PPO, 500k steps | 82% | Training works |
| 3 | Qwen's reach bonus, one seed | 94% | Looks like a big win |
| 4 | Old reward, 3 seeds | 63% | One seed was flattering |
| 4 | Qwen's reward, 3 seeds | 59% | No real gain |
| 5 | Old reward, 1M steps | 86.5% | Longer training helps |
| 6 | Qwen's new pick, 1M steps | 91.5% vs 88.2% | Too close to call |

Steps 1 to 3 use 50 test runs. Steps 4 and 5 use 200. Step 6 compares Qwen's pick with mine on the same final test.
