# Why Does Celeste Feel So Good to Play?

- Source: https://www.youtube.com/watch?v=yorTG9at90g
- Language: English
- Speakers detected: 3

---

[00:00:00] Speaker 1: [gentle music] If you're making a platformer, you've got to get your main character feeling good. Because sloppy physics, unresponsive controls, floaty jumps, and imprecise movement are completely toxic in platformer design. So it's vitally important you get this stuff right. And if you wanted a character to learn from, you could do a lot worse than looking at Madeline, a 20-something wannabe mountain climber, and protagonist of 2018's award-winning platformer, Celeste. Her controls are tight, precise, and responsive. You can put her exactly where you want, and ping from platform to platform with fluidity and accuracy.

[00:00:47] Speaker 1: And the game not only works at a super casual level, but it even holds up when you delve deep into Celeste's toughest challenges. So how, exactly, is this achieved? Well, to figure it out, I went on a bit of a journey. I pulled apart the game's code, I went frame by frame on Madeline's animation, I chatted to Celeste speed runners, and I spoke to a couple people who know the game better than anyone else.

[00:01:14] Speaker 2: I'm Matt Thorson, a director, co-creator of Celeste.

[00:01:18] Speaker 3: Yeah, I'm Noel Berry, and programmer and co-creator on Celeste.

[00:01:21] Speaker 1: And so, after all that, here's what I learned about the killer controls of Celeste. So let's go back to the very beginning, and look at Madeline's most basic move, her run. A character's run can be split into three parts: acceleration, top speed, and deceleration. As in, once you start moving the stick, how long does it take the hero to get up to top speed, and how long does it take to stop when you let go? Getting these two curves right is especially important. Keep them short, and the character will feel stiff and robotic, like in Mega Man 11. Make them long, and the character will feel heavy and lumbering to set off, like in Super Meat Boy, and slippy and uncontrollable to stop, like in Super Mario Bros.

[00:02:11] Speaker 1: 3. That game generally feels great to play, but Mario does feel like he's running on ice at times. In Celeste, Madeline has ultra short acceleration and deceleration curves. It takes her about six frames to get to full speed, which happens roughly four times faster than Super Meat Boy. And she comes to a stop in just three frames, about nine times faster than Mario in New Super Mario Bros. U. Those digits are just high enough to make Madeline feel human, and to stop you from being able to do huge standing jumps, but short enough that she almost instantly does what you tell her to do. You're very rarely going to slip off the edge of a platform in this game. Her top speed is relatively low, too, and unlike Mario and Meat Boy, there's no run button to get even more speed.

[00:03:00] Speaker 1: I think this is just fast enough to feel fluid, but slow enough that you feel in total control at all times. We can do a similar process with the jump. First, we calculate the character's jump height by looking at how high they can jump compared to their own body size. So in New Super Mario Bros. U, Mario can jump to a point that's four times his own height, while Meat Boy can jump massively high to about six times his own height. And then we can look at each character's jump curve, noting the climb, hang time, and fall. This also gives us a total jump time. So Meat Boy has a tall and lengthy jump, making the character feel a bit floaty.

[00:03:47] Speaker 1: Yarni from Unravel, on the other hand, has a really short jump, and not much hang time, making this wooly rag doll feel surprisingly heavy and leaden. Madeline, again, sticks to the short end of the spectrum. She goes up and down very fast, but with quite a lot of hang time, so you can line up your landing. And she can jump to about three times her own height, giving her one of the shortest jumps around. Just like her run, these numbers are enough to make her feel bouncy and animated, but as far from floaty as you can get.

[00:04:26] Speaker 1: There's more that makes Madeline's basic movement feel good, of course. There's the fact that she can change direction very quickly with no skidding, and how she has massive amounts of air friction, which means if you stop moving the stick in midair, she'll almost instantly fall straight down. That makes it easier to land precisely where you want to. And then there's the more fundamental design of the game's camera. Celeste is a zoomed out game, where at times, the entire room is framed by a static viewpoint. This means that the screen isn't flipping out all over the place, which makes it easier to be precise with your runs and jumps. If Madeline is the only thing moving, it's easier to put her where you want to. The devs did have to compromise on detail for the characters and environments, but I think it was worth it.

[00:05:13] Speaker 1: Now, Madeline's movement is entirely hard-coded, and written in Visual Studio with the help of Microsoft's XNA framework. So the devs didn't use the built-in gravity or physics systems you sometimes find in game engines like Unity and Game Maker, as they prefer to have precise control over the player's input. So I asked Matt and Noel how they came to these numbers for Madeline's movement.

[00:05:39] Speaker 2: A lot of it is intuitive. A lot of it was just from making a lot of platformers. You get to get a sense of, um, what you want a platformer to feel like, and what works.

[00:05:48] Speaker 3: And a lot was just experimentation, right? Like, trying things and then getting people to play test it, and seeing how it feels, and watching them, and seeing like, "Oh, that did not work as intended, so this needs to be toned down, or this needs, you know-

[00:05:59] Speaker 2: Yeah

[00:05:59] Speaker 3: ... to be better."

[00:06:00] Speaker 2: Yeah, and, and it changed a lot through development, too. Um-

[00:06:04] Speaker 3: Yeah

[00:06:04] Speaker 2: ... yeah, yeah. Lots of, lots of little change, even big changes.

[00:06:08] Speaker 3: And it, like, in regards like how the pacing feels, like when you're platforming, like when should you be stopping and when should you be like, you know, like more flowing, um, like the mechanics change to kinda like make that all feel better.

[00:06:21] Speaker 1: So those are the basics, but there's way more to Madeline in the form of two extra moves you can use when scaling the mountain. One is the climb. Hold the trigger and Madeline will snap to a wall, and then can climb up it and bounce off for a springy wall jump. Unlike Meat Boy, who slides up walls uncontrollably, Madeline sticks to surfaces like glue. Climbing is dictated by a stamina system. Madeline's got 110 stamina points, though that's not shown to the player, and they depreciate at different rates depending on whether you're holding still, climbing, or doing a climb jump. The other move is the dash. Hit the dash button and Madeline will fire off into the direction you're holding.

[00:07:07] Speaker 1: She can only dash once in midair, elegantly represented by her hair turning blue. So you'll either need to touch the ground or grab a crystal to replenish your stock. The dash does take control away from you because Madeline fires in one direction at max speed, but that's only for the first 0.15 seconds of the move. From there, she slows down, and you're given control back, meaning you can cancel the momentum of the dash to stop yourself flinging into spikes. This gives the move more nuance and expressiveness compared to the same more static move in Celeste's Pico-8 precursor. With these three mechanics, the jump, the climb, and the dash, Celeste becomes a rapid fire resource management puzzle of managing vertical space and picking when and where to execute different moves.

[00:07:58] Speaker 1: A jump here, a dash there, onto the wall, then back off to regain stamina and replenish your dash before jetting off again. Each move has its own feel, speed, and level of control, giving the game an exciting, ever-changing pace. All part of the developer's plan, as it turns out.

[00:08:16] Speaker 2: Like, like a lot of problems in Celeste can be solved in multiple ways. Like, you could either dash or you could climb. Um, and then, you know, there's some that you can only use one or the other, or you have to use both in different combinations. But, um, the dash was always supposed to be sort of the more chaotic option where it's kind of harder to control, whereas the climb is more methodical and, like, you have more precise control of it.

[00:08:40] Speaker 1: It's not just the numbers that make Madeline's move set feel so good. Art, animation, and sound effects help sell the feeling, too. Like the squash and squeeze on her jump, which really emphasizes the movement in her body. The way tiny dust particles kick up and the controller rumbles when you hit the ground to sell the impact. The four-frame pause and microscopic screen shake whenever you dash, which makes the jolting movement feel even more heightened. And the trail of shadows and the blazing white contrail which emphasize the speed and direction. Celeste isn't a bonkers Vlambeer-style juice fest, but these subtle and short-lived effects do a lot of heavy lifting in making the game feel better and giving feedback to your inputs and actions.

[00:09:28] Speaker 1: While Celeste is a very hard game at times, and gets even harder if you go for the strawberries and cassette tapes and B-side levels and so on, the developers are actually extremely generous to the player, with an untold number of hacks and special cases in the code that make the game way less punishing. The most famous, perhaps, is the way you can jump a few frames after leaving a platform and still spring into the air. This is called coyote time, named after the bits in Looney Tunes cartoons where characters run off platforms and keep sprinting in midair. But there are loads of others hidden in the code. Dashing into a corner won't bonk you into oblivion, but you'll merely sail around the edge of the platform. Spikes have a small hit box, so you won't die if you touch the very tip.

[00:10:13] Speaker 1: These traffic light blocks will still grant you momentum, even if you're a little late on the button press. If you do a climb jump but quickly push away from the wall, the game switches to a wall jump and refunds the stamina. And if you jump just before touching the ground, the game will remember that and execute the command when you land.

[00:10:32] Speaker 3: 'Cause it, it, it feels bad if you, like, press jump, like, the frame before you touch the ground, and you touch the ground, and there's, like, nothing. Like, you wanna, you wanna feel like, no, I, I pressed the jump button. I was, like, right there.

[00:10:40] Speaker 2: Yeah.

[00:10:41] Speaker 3: Um, it just feels like... It feels like the game messed up. It feels like the game missed your input or something, like it got eaten. Uh, and you don't want that. You wanna feel like, like you're in control of your character and it's doing what you want it to do.

[00:10:52] Speaker 2: Yeah.

[00:10:52] Speaker 3: Um, and then, and then when you mess up, it's more on, like... It's more on the player figuring out, like, how do I, you know, solve this problem and execute it better? And not like, oh, I was one frame off, and it just, like-

[00:11:02] Speaker 2: Yeah

[00:11:02] Speaker 3: ... the game just killed me.

[00:11:03] Speaker 2: Yeah.

[00:11:04] Speaker 3: Um-

[00:11:04] Speaker 2: It's like, it's like working on the player's intent rather than, like, making it a precise simulation of, like, pressing buttons at the correct time.

[00:11:11] Speaker 3: And-

[00:11:12] Speaker 2: Um-

[00:11:12] Speaker 3: ... the cool thing, too, about that is, like, for actual, like, really pro players, people who get really, really good at it, it does come down to those frames. Like, even if you, like, you say, like, oh, like you get three frames off of a ledge and you can still jump, but then, you know, for a, a, a normal player, that just, like, just makes the game feel better. Um, but then for pro players who actually are trying to get through a level, like, super fast or, like, trying to execute something perfectly, then, then they actually get down to the frames of, like, no, I have three extra frames, so I can use those to, like, get across this gap I wasn't supposed to get across, or, like-

[00:11:43] Speaker 2: Maybe use it

[00:11:43] Speaker 3: ... do this thing faster.

[00:11:44] Speaker 2: Yeah.

[00:11:44] Speaker 3: Yeah. Um, so you still get that kind of, like, frame perfect play that's possible, but then for casual players, it makes it a lot... Like, it just feels better.

[00:11:51] Speaker 1: It's a good point, and boy, have players found ways to get the most out of the game's movement code. I asked TGH, the world's top ranking Celeste speed runner, to explain some of the advanced techniques he uses to turn the game's toughest stages into graceful, effortless dances. First, there's the dash cancel, where a forward dash can be canceled at the last second and turned into a massive jump that flings you through the air with all the momentum of the dash.

[00:12:23] Speaker 1: Do this while crouching and you'll get the hyper dash, which is a lower but faster jump. You can extend these two moves by separating the dash and jump input slightly more, so Madeline regains her dash in midair. And for even more speed, says TGH, after extending a hyper dash, you can dash diagonally down forward to chain momentum, and in some cases, you can gain ludicrous speed. This is known as an ultra dash. You can also dash cancel upward along a wall for boosted height and vertical speed, which is called an up hyper or wall bounce. There are loads of other techniques too, and TGH says it's amazing just how fluidly all of these techniques come together and work so well with the level design.

[00:13:08] Speaker 1: That's likely because almost all of them are actually intended by the developers, and some are even taught to you in the game. Not that I can actually perform them, mind you. It was important to Matt and Noel that Madeline's movement felt great, even if you don't have tricky, well-designed levels to explore. After all, this was one of the key suggestions they had when I asked for tips they might give to someone making their own platform or character.

[00:13:34] Speaker 3: And just make sure the moment to moment feels good, so that like when, when someone was just sitting there with a controller and the room could be empty, but they can move their character and make like that feel good, like-

[00:13:42] Speaker 2: Yeah

[00:13:42] Speaker 3: ... that feel good.

[00:13:43] Speaker 2: Yeah, with, with no goals or anything, just make sure it's fun to be that character.

[00:13:47] Speaker 3: Yeah.

[00:13:47] Speaker 2: Um, like, like I remember playing Mario Sunshine and just running around Delfino Plaza-

[00:13:51] Speaker 3: Yeah

[00:13:51] Speaker 2: ... for hours 'cause it was just fun.

[00:13:52] Speaker 3: You just like can flip off stuff and all-

[00:13:54] Speaker 2: Yeah

[00:13:55] Speaker 3: ... all these things, like just the player itself can do all these cool-

[00:13:59] Speaker 2: Mm-hmm

[00:13:59] Speaker 3: ... like interactive things that just feel fun.

[00:14:01] Speaker 1: But making levels and adding in new mechanics like pinball bumpers, trampoline clouds, moving blocks, pelting wind, and kamikaze hotel owners can actually force you to go back to the movement code and change how things work.

[00:14:15] Speaker 2: I mean, like we decided early on what we wanted Madeline to be able to do, but the details of like the numbers definitely changed, and then the levels also changed, you know, in tandem with that. So yeah, you basically just like get the player character to where it feels all right. You know it's not perfect. You know you have to do testing and stuff, but you need levels to test too, so you, you know, make a bunch of levels and then you test and then you find out, oh, the, the player character has to change, and then you have to change 20 levels. And then-

[00:14:44] Speaker 3: Yeah

[00:14:44] Speaker 2: ... you have to [laughs] you know, like l- let, let different parts change other parts of the game and let it slowly reveal what it wants to be.

[00:14:52] Speaker 3: And you have to, I think with... You just have to be willing to throw away stuff sometimes too. Like this just, you know, this is a cool idea-

[00:14:57] Speaker 2: Yeah

[00:14:57] Speaker 3: ... it was a cool direction, but it wasn't working. It's like progressing what the game is because-

[00:15:01] Speaker 2: Yeah

[00:15:01] Speaker 3: ... you're learning about what the game actually is and you're figuring things out. So even though you're throwing work away, um, it's like a learning experience that like ultimately makes the game better.

[00:15:11] Speaker 2: Yeah.

[00:15:11] Speaker 3: I don't know.

[00:15:11] Speaker 2: It's like, it's still work that goes toward completing the game-

[00:15:14] Speaker 3: Yeah

[00:15:14] Speaker 2: ... even if it doesn't manifest as content in the game, right?

[00:15:17] Speaker 3: Yeah. Yeah.

[00:15:17] Speaker 2: It becomes part of your knowledge that you use to make the rest of the content.

[00:15:24] Speaker 1: Now, Celeste shows a great way to do very tight and responsive controls, but that's just one way to do a platformer. Tweak those curves, and you can get very different results, like the realistic animation of Playdead's Inside or the intense air control of N+. Or Sonic games, which are all about building and maintaining momentum, so it's suitable that Sonic has a ridiculously long acceleration curve and likewise struggles to come to a complete stop. Still, I think Madeline's a really good place to start when thinking about platformer character design. Matt and Noel's work shows the importance of getting the curves right when building basic movement, adding mechanics that introduce very different ways to navigate the space, using feedback to emphasize movement, being forgiving about pixel precision, increasing the skill ceiling with advanced movement, and not being afraid to test, tweak, and toss away work throughout the lengthy process of getting this stuff right.

[00:16:29] Speaker 1: Thanks so much for watching. There's a post on my Patreon now where I talk more about the run and jump graphs in this episode. And those who back the show at $5 or more can watch the full interview with Matt and Noel right now. Did you come up with the term, um, coyote time, Matt? Was that your invention?

[00:16:49] Speaker 2: No, that was a, a player I think. Wasn't it?

[00:16:53] Speaker 3: I don't know, actually.

[00:16:53] Speaker 2: It was... I think it was in the PICO-8 one. A player called it coyote time, and we were like, "That's a good name." [laughs]

[00:17:00] Speaker 3: I've heard, I've heard it used for other platforms too.

[00:17:02] Speaker 2: Okay. Okay.

[00:17:03] Speaker 3: Um-

[00:17:03] Speaker 2: I think, I think it comes from players. I don't think developers made that term up.

[00:17:06] Speaker 3: Yeah. I'm not sure. Yeah.

[00:17:07] Speaker 2: I think that's a player term, which is cool. I think developers should take it.

[00:17:10] Speaker 3: Yeah, it's a good word.

[00:17:11] Speaker 2: Yeah. [laughs]

[00:17:12] Speaker 1: Sounds like we need to do some detective work. Uh, please remember that the GMTK Game Jam begins this Friday, so keep an eye on itch.io and this YouTube channel for more info. And don't forget to subscribe and hit the bell button if you want new game design content to keep appearing in your sub box. See you later.
