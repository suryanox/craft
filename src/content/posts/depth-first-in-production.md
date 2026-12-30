---
title: Depth first search in production
description: I didn't expect to use my college algorithms so soon. Then my first assignment arrives.
date: 2020-09-07
draft: false
---

In university, we all learn these data structures. It starts with basic data structures like arrays and lists. And eventually it gets to DFS and graphs. Somewhere along the way, we all think nice. But I'm probably never gonna use these.

And so was I, thinking the same. Then I joined my first company in 2020. I finished orientation and got my first assignment while I was still on probation. And there it was. The first thing I was asked to build needed a depth-first search. I had to find my way to the solution myself.

The product is an ETL tool. One of its features lets you import an OpenAPI schema as YAML or JSON, or provide a link to the schema, then press Import. Your APIs are supposed to show up as a tree, a bit like they do in [Postman](https://www.postman.com/) or [Insomnia](https://insomnia.rest/).

The feature is already there. It just isn't ready for production, and it's easy to see why. Every path appears on its own line. You click one, and nothing happens.

<figure>
<img src="/craft/media/dfs-before.svg" alt="A flat list of the 20 Petstore operations">
<figcaption>Roughly what you get, redrawn with the Petstore example.</figcaption>
</figure>

It just isn't very user friendly either.

So the experience is bad in a few ways. It doesn't work completely. And even when the endpoints are there, finding the one you want is difficult. A path might support `GET`, `PUT` and several other methods, but in this flat list they are hard to distinguish and track down.

So my task is to make it a tree, make it user friendly and get it shipped. Once it works, you should be able to drag an API directly into Northwoods [GoDiagram](https://godiagram.com/) designer for WinForms. I won't get into the designer in detail here. The important part is that the tree node becomes a GoDiagram node with its fields already filled in, ready to add to the rest of your ETL flow.

<strong>So I start working on my first task...</strong>

The first thing I need to figure out is what a path actually is. Take `/pet/{petId}/uploadImage`. It looks like one long string, but it has 3 parts. `pet`, then `{petId}`, then `uploadImage`. Plenty of other paths start with the same parts.

And the design I get from the designer gives me a clue too. It has a plus sign, and `/pet` appears only once.

<figure>
<img src="/craft/media/dfs-tree-clue.svg" alt="An API tree with a collapsed pet branch marked by a plus sign">
<figcaption>The tree from the Figma design.</figcaption>
</figure>

Now look at the schema.

<figure>
<img src="/craft/media/dfs-schema-pet.svg" alt="Five OpenAPI paths that all start with /pet, one per line">
<figcaption>A few full paths from the Swagger schema.</figcaption>
</figure>

Notice that several endpoints from the Swagger document start with the same path and traverse a similar route. So the tree is already there in the data. I just need to render it.

And to walk a tree, we did study exactly this in our data structures course at university. I pick a branch, follow it all the way down, render what I find, then come back and take the next branch. Isn't that the definition of depth first search?

<aside class="tip">
<span><strong>What is depth first search?</strong> Picture exploring a maze. You follow one corridor until it ends, then go back to the last turn and try another.</span>
</aside>

<figure>
<img src="/craft/media/dfs-walk.svg" alt="Animated tree of the Petstore paths, highlighted depth first through pet, store and user">
<figcaption>One branch at a time, all the way down.</figcaption>
</figure>

The whole idea fits into a few lines of code.

<figure>

```csharp
void Walk(Node node, int depth)
{
    foreach (var method in node.Methods)
        Render(method, depth);

    foreach (var child in node.Children)
    {
        Render(child.Name, depth);
        Walk(child, depth + 1);
    }
}
```

<figcaption>Render what's here, then go deeper.</figcaption>
</figure>

Could I use breadth-first search instead? Sure. It would visit the same nodes. But a tree on screen reads from top to bottom, one branch after another, and depth-first search gives me exactly that order.

Depth first search is pretty fast, and the feature is now user friendly too.

So the tree is finally here, just the way we want it. The next step is using WinForms drag and drop to bring an API onto the Northwoods diagram view and pre-fill its details, which are already part of the tree node's metadata. So it's kind of an easy job, and I get it done.

It is 2020. There is no AI to ask, so I work out the plan myself. Then it ships.

<figure>
<img src="/craft/media/dfs-after.svg" alt="A collapsible API tree with one operation dragged onto a diagram">
<figcaption>Where it ends up, a tree you can drag from.</figcaption>
</figure>

So if you're in university, wondering whether you'll ever use this stuff, you might. For me, it took one assignment, the very first one.
