require('dotenv').config();
const express = require('express');
const app = express();
var cors = require('cors');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const Stripe = require('stripe');
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
const jwt = require("jsonwebtoken");

const port = process.env.PORT || 3000;

// secret keys
// MongoDB_URI=mongodb+srv://code_stack:qtzwzyX0l9BwRi2s@cluster0.shcxnwl.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
// STRIPE_SECRET_KEY=sk_test_51RfFA202V2wNyqDPSbnlKVZ0HD6NaneaHZTJAxzvRnQVGrU1MacgJjYnrqsl4ZzygdfNBzwtxY7jOZfWfIBorghH002cAu2fTI
// JWT_SECRET=DD62ADB9586D4A81C6BA17B92073F32529C5466AF041591A69982417B0BC6327464C0DDA3B7F5E3AF5CD23C186707A96951E131699CA97974C4
// D7BA73E355969

// middleware
app.use(cors());
app.use(express.json());

// verify access token
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).send({ message: 'unauthorized access' });
  }

  const token = authHeader.split(" ")[1];

  console.log(token);

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).send({ message: 'forbidden access' });
    }
    req.decoded = decoded;
    next();
  });
}
// user: code_stack
// pass: qtzwzyX0l9BwRi2s


const uri = process.env.MongoDB_URI;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    const usersCollection = client.db('Code_Stack_DB').collection('users');
    const postsCollection = client.db('Code_Stack_DB').collection('posts');
    const votesCollection = client.db('Code_Stack_DB').collection('votes');
    const commentsCollection = client.db('Code_Stack_DB').collection('comments');
    const paymentsCollection = client.db('Code_Stack_DB').collection('payments');
    const tagsCollection = client.db('Code_Stack_DB').collection('tags');
    const announcementsCollection = client.db('Code_Stack_DB').collection('announcements');
    const searchedCollection = client.db('Code_Stack_DB').collection('searched');


    // jwt api
    app.post('/jwt', async (req, res) => {
      const user = req.body;
      const token = jwt.sign(user, process.env.JWT_SECRET);

      res.send({ token })
    });






    // users related apis

    // user all or search api and pagination
    app.get('/users', verifyToken, async (req, res) => {
      const search = req.query.search || '';
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 10;
      const skip = (page - 1) * limit;

      const query = {
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } }
        ]
      }

      try {
        const users = await usersCollection.find(query).skip(skip).limit(limit).sort({ created_at: -1 }).toArray();
        const total = await usersCollection.countDocuments();

        res.status(200).send({ users, total });
      }
      catch {
        res.status(500).send({ error: 'failed to fetch users' })
      }
    });

    // get users profile
    app.get("/users/:email", verifyToken, async (req, res) => {
      try {
        const email = req.params.email;

        if (!email) {
          return res.status(400).json({ error: "Email is required" });
        }

        const user = await usersCollection.findOne({ email });

        if (!user) {
          return res.status(404).json({ error: "User not found" });
        }

        res.status(200).json(user);
      } catch (error) {
        console.error("GET /users/:email error:", error);
        res.status(500).json({ error: "Internal server error" });
      }
    });

    // set about me in the profile
    app.patch('/users/:email', verifyToken, async (req, res) => {
      const email = req.params.email;
      const { aboutMe, name, phone, address } = req.body;

      const query = { email }

      const updateDoc = { $set: { aboutMe, name, phone, address } };

      try {
        const result = await usersCollection.updateOne(query, updateDoc);
        if (result.modifiedCount === 0) {
          return res.status(404).json({ message: 'User not found or no changes made' });
        }
        res.status(201).json(result);
      }
      catch (error) {
        res.status(500).json(error);
      }
    });

    // admin toggle api
    app.patch('/users/:id/toggle-admin', verifyToken, async (req, res) => {
      const userId = req.params.id;

      try {
        const user = await usersCollection.findOne({ _id: new ObjectId(userId) });
        if (!user) {
          return res.status(404).send({ error: 'user not found' });
        }

        const newRole = user?.role === 'admin' ? 'user' : 'admin';

        const result = await usersCollection.updateOne({ _id: new ObjectId(userId) }, {
          $set: { role: newRole }
        });

        res.status(201).send(result);
      }
      catch {
        res.status(500).send({ error: "Failed to update role" });
      }

    });

    // save user info in db by register
    app.post("/users", verifyToken, async (req, res) => {
      try {
        const userInfo = req.body;

        // 2️⃣ Check if user with same email already exists
        const existingUser = await usersCollection.findOne({ email: userInfo.email });

        if (existingUser) {
          return res.status(409).json({ error: "User with this email already exists" });
        }

        const result = await usersCollection.insertOne(userInfo);

        res.status(201).json(result);
      } catch (error) {
        res.status(500).json({ error: "Failed to add user" });
      }
    });





    // user post related apis

    // get total posts count of an email
    app.get('/posts/count', async (req, res) => {
      const { email } = req.query;
      const result = await postsCollection.countDocuments({ authorEmail: email });
      res.status(200).json(result);
    });

    // get posts by certain email and pagination
    app.get('/posts', verifyToken, async (req, res) => {
      const email = req.query.email;
      const page = parseInt(req.query.page);
      const limit = parseInt(req.query.limit);
      const skip = (page - 1) * limit;

      if (!email) {
        return res.status(404).json({ message: 'no user found' });
      }

      const query = { authorEmail: email };

      const posts = await postsCollection.find(query).skip(skip).limit(limit).sort({ createdAt: -1 }).toArray();
      const total = posts.length;

      res.status(200).json({ posts, total });
    })

    // to show home page all newest posts
    app.get('/posts/home', async (req, res) => {
      const page = parseInt(req.query.page);
      const limit = parseInt(req.query.limit);
      const skip = (page - 1) * limit;

      try {
        const posts = await postsCollection.find().sort({ createdAt: -1 }).skip(skip).limit(limit).toArray();

        const total = await postsCollection.estimatedDocumentCount();

        res.status(200).send({ posts, total });
      }
      catch (error) {
        res.status(500).send({ message: 'Failed to fetch popular posts' });
      }
    });

    // popular posts
    app.get('/posts/home/popular', async (req, res) => {
      const page = parseInt(req.query.page);
      const limit = parseInt(req.query.limit);
      const skip = (page - 1) / limit;

      try {
        const pipeline = [
          {
            $addFields: {
              voteDifference: ['$upVote', '$downVote']
            }
          },
          { $sort: { voteDifference: -1 } },
          { $skip: skip },
          { $limit: limit }
        ];

        const posts = await postsCollection.aggregate(pipeline).toArray();
        const total = await postsCollection.estimatedDocumentCount();

        res.status(200).send({ posts, total });
      }
      catch (error) {
        res.status(500).send({ message: 'Failed to fetch popular posts' });
      }
    });

    // get posts by search api
    app.get('/posts/search', async (req, res) => {
      const { tag } = req.query;

      if (!tag) {
        return res.status(400).send({ message: 'Tag query is required' });
      }

      const searchQuery = { tag: { $regex: tag, $options: 'i' } };

      const result = await postsCollection.find(searchQuery).sort({ createdAt: -1 }).toArray();

      res.status(200).send(result);
    });

    // get posts all tags api
    app.get('/posts/tags', async (req, res) => {
      const pipeline = [
        {
          $group: { _id: '$tag' }
        },
        {
          $project: {
            _id: 0,
            tag: '$_id'
          }
        }
      ]
      try {
        const tags = await postsCollection.aggregate(pipeline).toArray();
        res.send(tags);
        console.log(tags);
      } catch (error) {
        console.error("Error fetching tags:", error);
        res.status(500).send({ message: "Server Error", error: error.message });
      }
    });


    // get single post info
    app.get('/posts/:id', async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await postsCollection.findOne(query);
      res.status(200).send(result);
    });

    // to post a post by user
    app.post('/posts', verifyToken, async (req, res) => {
      const post = req.body;
      const result = await postsCollection.insertOne(post);
      res.status(201).send(result);
    });

    // vote system
    app.patch('/posts/vote/:id', verifyToken, async (req, res) => {
      const postId = req.params.id;
      const { voteType, userEmail } = req.body;

      // find existing votes
      const existingVote = await votesCollection.findOne({ postId, userEmail });

      if (!existingVote) {
        const voteDoc = { postId, userEmail, voteType };

        const update = voteType === 'upvote' ? { $inc: { upVote: 1 } } : { $inc: { downVote: 1 } };

        await postsCollection.updateOne({ _id: new ObjectId(postId) }, update);
        await votesCollection.insertOne(voteDoc);

        return res.send({ message: 'successfully voted' })
      }

      if (existingVote.voteType === voteType) {
        return res.send({ message: 'Already voted this way' });
      }

      let updatePost = {};
      if (voteType === 'upvote') {
        updatePost = { $inc: { upVote: 1, downVote: -1 } };
      }
      else {
        updatePost = { $inc: { downVote: 1, upVote: -1 } };
      }

      await postsCollection.updateOne({ _id: new ObjectId(postId) }, updatePost);
      await votesCollection.updateOne({ _id: existingVote._id }, { $set: { voteType } });

      return res.send({ message: 'Vote changed' });
    });

    // for deleting a certain post
    app.delete('/posts/:id', verifyToken, async (req, res) => {
      const id = req.params.id;
      const result = await postsCollection.deleteOne({ _id: new ObjectId(id) });
      res.status(204).send(result);
    });





    // comments related apis
    app.get('/all-comments', async (req, res) => {
      const comments = await commentsCollection.find().toArray();
      res.status(200).send(comments)
    })

    // for single post get all the comment
    app.get('/comments', async (req, res) => {
      const postId = req.query.postId;
      const comments = await commentsCollection
        .find({ postId })
        .sort({ createdAt: -1 })
        .toArray();
      res.status(200).send(comments);
    });

    // get all reported comments
    app.get('/reported-comments', verifyToken, async (req, res) => {
      const reported = await commentsCollection.find({ isReported: true }).sort({ reportedAt: -1 }).toArray();
      res.send(reported)
    })

    // post comment
    app.post('/comments', verifyToken, async (req, res) => {
      const { postId, email, comment, postTitle, name, userImage, createdAt } = req.body;

      // Step 1: Check if this user already commented on this post
      const existingComment = await commentsCollection.findOne({ postId, email });

      if (existingComment) {
        return res.status(400).send({ message: 'You have already commented on this post.' });
      }

      // Step 2: Insert the comment if not found
      const newComment = {
        postId,
        postTitle,
        name,
        email,
        userImage,
        comment,
        createdAt,
      };

      const result = await commentsCollection.insertOne(newComment);

      // increment of post count
      const commentCountResult = await postsCollection.updateOne(
        { _id: new ObjectId(postId) },
        {
          $inc: { commentCount: 1 }
        });

      res.send({
        commentResult: result,
        commentCountUpdate: commentCountResult,
        message: 'Comment added and post updated',
      });

    });

    // report a comment
    app.patch('/comments/report', verifyToken, async (req, res) => {
      const { commentId, feedback } = req.body;

      console.log('commentId and feedback', commentId, feedback);

      if (!commentId || !feedback) {
        return res.status(400).send({ message: 'Missing report data' })
      }

      const result = await commentsCollection.updateOne(
        { _id: new ObjectId(commentId) },
        {
          $set: {
            isReported: true,
            reportReason: feedback,
            reportedAt: new Date().toISOString(),
          }
        }
      );

      res.status(201).send(result);
    });

    // dismiss a report comment
    app.patch('/comments/:id/dismiss-report', verifyToken, async (req, res) => {
      const id = req.params.id;

      const result = await commentsCollection.updateOne(
        { _id: new ObjectId(id) },
        {
          $set: {
            postId: null,
            isReported: false
          }
        }
      );

      res.send(result);
    })

    // delete a reported comment
    app.delete('/comments/:id/delete-report', verifyToken, async (req, res) => {
      const id = req.params.id;

      const result = await commentsCollection.deleteOne({ _id: new ObjectId(id) });

      res.send(result);
    })



    // payment related api

    // create payment intent
    app.post('/create-payment-intent', verifyToken, async (req, res) => {
      const { amount } = req.body;

      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: amount * 100, // Stripe uses cents
          currency: 'usd',
          payment_method_types: ['card'],
        });

        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (err) {
        console.error(err);
        res.status(500).send({ error: err.message });
      }
    });

    // save payments in collection
    app.post('/payments', verifyToken, async (req, res) => {
      const { userName, userEmail, amount, method, transactionId, paidAt } = req.body;

      if (!userEmail || !amount || !method || !transactionId) {
        return res.status(400).json({ error: "Missing required payment info" });
      }

      try {
        const paymentEntry = {
          userName,
          userEmail,
          amount,
          method,
          transactionId,
          paidAt
        };

        // post payment data
        const paymentResult = await paymentsCollection.insertOne(paymentEntry);

        // update users collection bronze to gold
        const posts = await usersCollection.updateOne(
          { email: userEmail },
          { $set: { badge: 'gold' } });

        res.status(201).send({ paymentResult, posts });
      }
      catch (error) {
        res.status(500).send({ error: error.message });
      }
    });




    // stats count related apis
    app.get('/site-stats', verifyToken, async (req, res) => {
      try {
        const postsCount = await postsCollection.estimatedDocumentCount();
        const commentsCount = await commentsCollection.estimatedDocumentCount();
        const usersCount = await usersCollection.estimatedDocumentCount();

        res.status(200).send({
          postsCount: postsCount,
          commentsCount: commentsCount,
          usersCount: usersCount
        })
      }
      catch (error) {
        res.status(500).send({ message: "Server error", error });
      }
    })




    // tags related apis

    // get all tags
    app.get('/tags', async (req, res) => {
      const result = await tagsCollection.find().toArray();
      res.status(200).send(result);
    });

    // post a tag by admin
    app.post('/tags', verifyToken, async (req, res) => {
      const { tag, createdAt, addedBy } = req.body;

      if (!tag) {
        return res.status(400).json({ error: "Tag is required" });
      }

      // Convert to lowercase for consistent checking
      const tagName = tag.trim().toLowerCase();

      // Check if tag already exists
      const existingTag = await tagsCollection.findOne({ tag: tagName });

      if (existingTag) {
        return res.status(409).json({ error: "Tag already exists" });
      }

      // Insert new tag
      const result = await tagsCollection.insertOne({
        tag: tagName,
        createdAt,
        addedBy
      });

      res.status(201).send(result);
    });



    // announcement related apis

    // post a announcement
    app.get('/announcements', async (req, res) => {
      const result = await announcementsCollection.find().sort({ createdAt: -1 }).toArray();
      res.status(200).send(result);
    })

    app.post('/announcements', verifyToken, async (req, res) => {
      const announcement = req.body;

      const result = await announcementsCollection.insertOne(announcement);

      res.status(201).send(result)
    })




    // searched tag save and get related api
    app.get('/searched-tag-get', async (req, res) => {
      const result = await searchedCollection.find().sort({ createdAt: -1 }).toArray();
      res.send(result)
    })

    app.post('/searched-tag-save', async (req, res) => {
      const searched = req.body;

      console.log('search info', searched);

      const result = await searchedCollection.insertOne(searched);

      res.send(result)
    });




    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();
    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);







app.get('/', (req, res) => {
  res.send('CodeStack Website is running <code></code>')
})

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})
