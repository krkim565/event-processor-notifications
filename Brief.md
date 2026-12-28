Note: this is assuming that there is no pre-existing notification system for customers.

# Dilemma
Imagine you just sent your old VHS tapes to Legacybox to have them digitized. You would probably be nervous if you didn’t hear any updates about your order, especially if you are a first-time customer. What if your precious memories got lost in the mail? What if there’s an issue with a specific tape? You would not know anything until one day, weeks later, you receive your tapes back along with their digital counterparts. However, you should be kept in the loop throughout the whole digitization process. If there are any hiccups along the way, you should also be immediately notified.

# Solution
What I would build out is a system to notify customers of the following:

1. When their box is received
2. How many items were received
3. When each item is successfully digitized
4. If any items need attention
5. When the whole order passes Legacybox’s quality checks
6. When the items are available to be viewed online for the customer
7. When their box is on the way back to the customer

# First MVP
What I would build first, however, is the capability to send immediate updates to the user through email. Specifically for points 1,2,4,6, and 7. Additionally, I would have the daily digest contain the order’s progress such as how many of their items are digitized so far or when the whole order passes quality checks. For example, the message could have “90 out of 95 done.” These capabilities are imperative to gain the user’s trust and to relieve them of any worries about the status of their order.

Immediate updates that come up between 7pm and 9am ET are held until 9am ET, so we don't worry a family overnight.

# Future MVPs
In the future we could also show the same updates in the existing app. This way they can view the status of their order independently from our own email notifications. With the app we could also automate how a user takes action for an item that requires attention.

# Rollout
Two things we could do would help us immensely with rolling out this feature successfully i.e. without major issues: doing a shadow release and enabling a feature flag.

First we would generate notifications and instead of sending them we would keep them on our end to monitor if there are any outdated emails being generated. Once that first wave demonstrates that there are no outdated emails being generated, we will turn on a feature flag to enable it for 5% of our customers, then 25%, and then everyone.

If at any point, we notice an outdated or duplicate notification being sent, we will disable the feature flag and troubleshoot.

# Customer Support
Our support team would need to know what each immediate notification looks like, what to tell customers if an item requires attention, where to look for a customer’s order status and where to see the exact message(s) that were sent to the user. Our emails invite customers to reply, so support would also need to answer those replies. Someone also needs to own the events our system sets aside for review.

# Metrics to keep an eye on
One number to move, i.e. one number we would want to reduce, is how many support tickets we receive where customers inquire about their order status.

One number to watch is how many times, if any, a user gets an outdated or duplicate message. We would want this number to remain at 0.

# Questions pending
- Is it possible for our users to get a refund for the items that were unable to be digitized?
- Do we send back items we can't play?
- What is the call to action for customers if there is an issue with their item? Can the item be repaired? If so, how long would it take to repair? (If repairs usually succeed within a few hours, we could wait before alerting the customer of an item needing attention)
- I would ask the customers: after what length of time would you start worrying?
- I would also ask them: what is the latest time you would prefer receiving an email?
