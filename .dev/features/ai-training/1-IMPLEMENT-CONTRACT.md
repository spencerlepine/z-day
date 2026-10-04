I'm not ready to build out the AI of the game, but I need to get my source code ready for this.
I threw together the source code and it's working OK with the controller, but I don't think there's a robust API and system that will be usable by the AI training thing.

Can you audit the current menu controls and player controller in my game?
I'll need to make sure this is robust and ready for the AI. I think I already have the entire game flushed out so we should be able to have a finalized contract and simple API.
When you get the source code finalized, also have unit test that are going to be very robust and enforced this contract.

And the other half of this is the propagating and outputting the game state. This is more open and I don't really know how it's being implemented, but figure out what contract that it's expecting and start implementing that as well.

---


The other portion of this is having a snapshot of the game state and it replayable - but that's a pretty complex feature and that's out of scope for now.