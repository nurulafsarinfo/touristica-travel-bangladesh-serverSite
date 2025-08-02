require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 5000;

const stripe = require('stripe')(process.env.PAYMENT_GATEWAY_KEY);

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });


app.use(cors({
    origin: ["http://localhost:5173", "https://touristica-travels.web.app"],
    credentials: true,
}));

app.use(express.json());


const verifyToken = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
        return res.status(401).send({ message: 'Unauthorized access' });
    }

    const token = authHeader.split(' ')[1];

    // identify token 
    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
        if (err) {
            return res.status(403).send({ message: 'Forbidden access' });
        }
        req.decoded = decoded;

        next();
    });
};







const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.pebgaij.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

async function run() {
    try {
        const db = client.db('touristicaDB');
        const travellersCollection = db.collection('travellers');
        const guidesCollection = db.collection('beGuideReq');
        const packagesCollection = db.collection('allPackages');
        const bookingsCollection = db.collection('allBookings');
        const paymentsCollection = db.collection('allPaymentsData');
        const storyCollection = db.collection('stories');


        const verifyAdmin = async (req, res, next) => {
            const email = req.decoded.email;
            const query = { email: email };
            const user = await travellersCollection.findOne(query);

            if (!user || user.role !== 'admin') {
                return res.status(403).send({ message: 'Forbidden access! ' });
            }
            next();
        }

        // for jwt token
        app.post('/jwt', async (req, res) => {
            const user = req.body;

            // making token
            // jwt.sign(payload, secret_key, options)
            const token = jwt.sign(user, process.env.ACCESS_TOKEN_SECRET, {
                expiresIn: '365d'
            });

            res.send({ token });
        })


        app.get('/users/:email/role', verifyToken, async (req, res) => {
            try {
                const email = req.params.email;
                if (!email) {
                    return res.status(400).send({ message: 'Email is required! ' });
                }

                const user = await travellersCollection.findOne({ email });

                if (!user) {
                    return res.status(404).send({ message: 'User not found!' })
                }

                res.send({ role: user.role || 'traveller' });

            } catch (error) {
                console.error('Enter getting user role', error);
                res.status(500).send({ message: 'Failed to get role' });
            }
        })


        // SAVE user in db 
        app.post("/users", async (req, res) => {
            const email = req.body.email;
            const userExist = await travellersCollection.findOne({ email });

            if (userExist) {
                const result = await travellersCollection.updateOne(
                    { email: email },
                    { $set: { last_log_in: new Date().toISOString() } }
                )
                return res.status(200).send({ message: "User already exists", inserted: false });
            }

            const user = req.body;
            const result = await travellersCollection.insertOne(user);
            res.send(result);
        })

        app.patch('/users/:email', async (req, res) => {
            const { email } = req.params;
            const data = req.body;

            const query = { email: email };
            const updateDoc = {
                $set: data,
            };

            try {
                const result = await travellersCollection.updateOne(query, updateDoc)
                res.send(result);
            } catch (error) {
                console.error('Error updating user: ', error);
                res.status(500).send({ message: 'Failed to update user' });
            }
        })


        // guide request 
        app.post('/beGuideRequest', verifyToken, async (req, res) => {
            try {
                const { title, reason, cvLink, name, experience, guideEmail, photoURL } = req.body;

                if (!title || !reason || !cvLink || !guideEmail) {
                    return res.status(400).json({ message: 'All fields are required' });
                }

                const newRequest = {
                    title,
                    reason,
                    cvLink,
                    name,
                    guideEmail,
                    experience,
                    photoURL,
                    status: 'pending', // default
                    createdAt: new Date()
                };

                const result = await guidesCollection.insertOne(newRequest);
                res.send(result);
            } catch (err) {
                console.error('Error submitting guide request:', err);
                res.status(500).json({ message: 'Server error' });
            }
        });







        // Get all trips/packages 
        app.get('/packages', async (req, res) => {

            try {
                const result = await packagesCollection.find().toArray();
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: 'Failed to fetch random packages' });
            }
            
        })

        // Get random packages 
        app.get('/packages/random', async (req, res) => {
            try {
                const result = await packagesCollection.aggregate([{ $sample: { size: 3 } }]).toArray();
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: 'Failed to fetch random packages' });
            }
        })

        // for single package 
        app.get('/packages/:id', verifyToken, async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };

            try {
                const result = await packagesCollection.findOne(query);
                if (!result) {
                    return res.status(404).send({ error: 'Packages not found!' });
                }
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: 'Failed to fetch package by ID' });
            }
        })


        // for all guides
        app.get('/allGuides', async (req, res) => {
            const query = { role: "guide" };
            try {
                const result = await travellersCollection.find(query).toArray();
                res.send(result);
            } catch (err) {
                res.status(500).send({ message: 'Failled to find all guides!' });
            }
        })


        // random guides 
        app.get('/guides/random', async (req, res) => {
            try {
                const pipeline = [
                    { $match: { role: 'guide' } },
                    { $sample: { size: 6 } }
                ];

                const result = await travellersCollection.aggregate(pipeline).toArray();

                res.send(result);
            } catch (err) {
                res.status(500).send({ error: 'Failed to fetch random guides' })
            }

        })

        app.get('/guides/:id', async (req, res) => {
            const id = req.params.id;

            // Validate ObjectId
            if (!ObjectId.isValid(id)) {
                return res.status(400).send({ message: 'Invalid guide ID format' });
            }

            try {
                const query = { _id: new ObjectId(id) };
                const result = await travellersCollection.findOne(query);

                if (!result) {
                    return res.status(404).send({ message: 'Guide not found' });
                }

                res.send(result);
            } catch (error) {
                console.error('Error fetching guide:', error);
                res.status(500).send({ message: 'Internal server error' });
            }
        });

        app.get('/bookings', verifyToken, async (req, res) => {
            try {
                const email = req.query.email;
                if (!email) {
                    return res.status(400).send({ message: 'Email query is required' })
                }
                const query = { email: email };
                const result = await bookingsCollection.find(query).toArray();
                res.send(result);
            } catch (err) {
                res.status(500).send({ message: 'Internal server error', err });
            }
        })

        // update booking data
        app.patch('/bookings/cancel/:id', verifyToken, async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: { status: 'cancelled' }
            }

            const result = await bookingsCollection.updateOne(query, updateDoc)
            res.send(result);
        })

        app.get('/booking/:id', verifyToken, async (req, res) => {
            try {
                const id = req.params.id;
                const booking = await bookingsCollection.findOne({ _id: new ObjectId(id) });

                if (!booking) {
                    return res.status(404).send({ message: 'Parcel not found' });
                }

                res.send(booking);
            } catch (error) {
                res.status(500).send({ message: "Internal server error", error })
            }
        })


        // Post booking data
        app.post('/bookings', verifyToken, async (req, res) => {
            try {
                const data = req.body;
                const result = await bookingsCollection.insertOne(data);
                res.status(201).send(result);
            } catch (error) {
                console.error("Failed to create booking", error);
                res.status(500).send({ message: 'Failed to create booking' });
            }
        })



        app.post('/create-payment-intent', async (req, res) => {
            const { price } = req.body;

            const amount = parseInt(price * 100);  // amount in cent

            const paymentIntent = await stripe.paymentIntents.create({
                amount,
                currency: 'usd',
                payment_method_types: ['card'],
            })

            res.send({
                clientSecret: paymentIntent.client_secret,
            })


        })

        app.post('/payments', async (req, res) => {
            try {
                const paymentData = req.body;

                const paymentResult = await paymentsCollection.insertOne(paymentData);

                const bookingId = paymentData.bookingId;
                if (!bookingId) {
                    return res.status(400).send({ message: 'Booking ID is required.' })
                }
                const query = { _id: new ObjectId(bookingId) };
                const updateDoc = {
                    $set: {
                        status: 'in review'
                    }
                }

                await bookingsCollection.updateOne(query, updateDoc);

                res.status(201).send(paymentResult);
            } catch (error) {
                console.error('Failed to proccess payment:', error);
                res.status(500).send({ message: 'Internal server error' })
            }
        })


        // 'add stories'
        app.post('/stories', upload.array('images', 5), async (req, res) => {
            try {
                const { title, storyText, authorName } = req.body;
                const images = req.files;

                if (!title || !storyText || !images || images.length === 0) {
                    return res.status(400).send({ message: 'Title, story, and images are required.' });
                }

                // প্রতিটি ছবিকে ImgBB-তে আপলোড করার জন্য Promise তৈরি করুন
                const uploadPromises = images.map(image => {
                    const formData = new FormData();
                    formData.append('image', image.buffer.toString('base64'));
                    return axios.post(`https://api.imgbb.com/1/upload?key=${process.env.IMGBB_API_KEY}`, formData);
                });

                // সব ছবি একসাথে আপলোড হওয়ার জন্য অপেক্ষা করুন
                const uploadResponses = await Promise.all(uploadPromises);

                // আপলোড হওয়া ছবিগুলোর URL গুলো সংগ্রহ করুন
                const imageUrls = uploadResponses.map(response => response.data.data.url);

                // ডাটাবেজে সেভ করার জন্য চূড়ান্ত অবজেক্ট তৈরি করুন
                const newStory = {
                    title,
                    storyText,
                    authorName,
                    images: imageUrls, // এখন এখানে ImgBB-এর URL গুলো থাকবে
                    createdAt: new Date(),
                };

                const result = await storyCollection.insertOne(newStory);
                res.status(201).send(result);

            } catch (error) {
                console.error("Error uploading story:", error.response ? error.response.data : error.message);
                res.status(500).send({ message: 'Failed to upload story.' });
            }
        });

        // get all stories
        app.get('/all-stories', async (req, res) => {
            try {
                const result = await storyCollection.find().toArray();
                res.send(result);
            } catch (err) {
                res.status(500).send({ message: 'Failed to get stories!' })
            }
        })


        // // get stories by id
        app.get('/stories/:id', verifyToken, async (req, res) => {
            try {
                const id = req.params.id;
                const query = { _id: new ObjectId(id) };

                const result = await storyCollection.findOne(query);
                res.send(result);
            } catch (err) {
                res.status(500).send({ message: 'Failed to get story by ID.' });
            }
        })



        // Get stories (all, random, or by email)
        app.get('/stories', async (req, res) => {
            try {
                // req.params.email এর বদলে req.query.email ব্যবহার করুন
                const email = req.query.email;

                if (email) {
                    const query = { authorName: email };
                    const result = await storyCollection.find(query).toArray();
                    return res.send(result);
                }

                const result = await storyCollection.aggregate([{ $sample: { size: 4 } }]).toArray();

                res.send(result);

            } catch (err) {
                console.error("Failed to get stories:", err);
                res.status(500).send({ message: 'Failed to get stories.' });
            }
        });

        // Delete a story by its ID
        app.delete('/stories/:id', verifyToken, async (req, res) => {
            try {
                const id = req.params.id;
                const query = { _id: new ObjectId(id) };
                const result = await storyCollection.deleteOne(query);
                res.send(result);
            } catch (error) {
                res.status(500).send({ message: 'Failed to delete story.' });
            }
        });




        // update story 
        app.patch('/stories/:id', verifyToken, async (req, res) => {
            const storyId = req.params.id;
            const { title, storyText, imagesToRemove, newImageUrls } = req.body;

            try {
                const query = { _id: new ObjectId(storyId) };
                const currentStory = await storyCollection.findOne(query);

                if (!currentStory) {
                    return res.status(404).send({ message: 'Story not found!' });
                }

                const remainingImages = currentStory.images.filter(img => !imagesToRemove.includes(img));

                const updatedImages = [...remainingImages, ...newImageUrls];

                const updateDoc = {
                    $set: {
                        title,
                        storyText,
                        images: updatedImages,
                        updatedAt: new Date().toISOString()
                    }
                }

                const result = await storyCollection.updateOne(query, updateDoc);

                res.send({
                    message: 'Story updated successfully',
                    modifiedCount: result.modifiedCount
                })

            } catch (error) {
                console.error('Error updating story:', error);
                res.status(500).send({ message: 'Internal server error' });
            }
        })

        // get assigned tour by email 
        app.get('/assigned-tours/:email', verifyToken, async (req, res) => {
            try {
                const email = req.params.email;
                const query = { toureGuideEmail: email };
                const assignedTours = await bookingsCollection.find(query).toArray();
                res.send(assignedTours);

            } catch (err) {
                res.status(500).send({ message: 'Failed to fetch assigned tours.' });
            }

        })

        // update guides assigned tour list 
        app.patch('/bookings/update-status/:id', verifyToken, async (req, res) => {
            const id = req.params.id;
            const { newStatus } = req.body;

            try {
                const query = { _id: new ObjectId(id) };
                const updateDoc = {
                    $set: { status: newStatus }
                }

                const result = await bookingsCollection.updateOne(query, updateDoc);

                res.send(result);

            } catch (err) {
                res.status(500).send({ message: 'Failed to update booking' })
            }
        })


        // get state for admin managment data
        app.get('/admin/stats', verifyToken, verifyAdmin, async (req, res) => {
            try {
                const totalPayments = await paymentsCollection.aggregate([
                    { $group: { _id: null, total: { $sum: "$price" } } }
                ]).toArray();

                const totalGuides = await travellersCollection.countDocuments({ role: 'guide' });
                const totalClients = await travellersCollection.countDocuments({ role: 'traveller' });
                const totalPackages = await packagesCollection.estimatedDocumentCount();
                const totalStories = await storyCollection.estimatedDocumentCount();

                res.send({
                    totalPayments: totalPayments[0]?.total || 0,
                    totalGuides,
                    totalClients,
                    totalPackages,
                    totalStories
                });
            } catch (err) {
                console.error("❌ Admin Stats Error:", err);
                res.status(500).send({ message: "Failed to fetch admin stats", error: err.message });
            }
        });

        // admin post packages
        app.post('/packages', verifyToken, async (req, res) => {
            try {

                const packageData = req.body;
                const result = await packagesCollection.insertOne(packageData);
                res.send(result)
            } catch (err) {
                res.status(500).send({ message: "Failed to post packages data!" });
            }
        })



        // 1. Get all users with search and filter functionality
        app.get('/users', verifyToken, verifyAdmin, async (req, res) => {
            try {
                const { search, role } = req.query;
                let query = {};

                if (search) {
                    query.$or = [
                        { name: { $regex: search, $options: 'i' } },
                        { email: { $regex: search, $options: 'i' } }
                    ];
                }

                // Add role filter to the query if provided
                if (role && role !== 'all') {
                    query.role = role;
                }

                const users = await travellersCollection.find(query).toArray();
                console.log('users are', users)
                res.send(users);

            } catch (error) {
                console.error("Failed to fetch users:", error);
                res.status(500).send({ message: 'Failed to fetch users.' });
            }
        });

        // 2. Update a user's role
        app.patch('/users/role/:id', verifyToken, verifyAdmin, async (req, res) => {
            try {
                const { id } = req.params;
                const { newRole } = req.body;

                if (!['tourist', 'guide', 'admin'].includes(newRole)) {
                    return res.status(400).send({ message: 'Invalid role specified.' });
                }

                const filter = { _id: new ObjectId(id) };
                const updateDoc = {
                    $set: {
                        role: newRole
                    }
                };

                const result = await travellersCollection.updateOne(filter, updateDoc);
                res.send(result);

            } catch (error) {
                console.error("Failed to update user role:", error);
                res.status(500).send({ message: 'Failed to update user role.' });
            }
        });


        // for manage candidates
        app.get('/guide-applications', verifyToken, verifyAdmin, async (req, res) => {
            try {
                const page = parseInt(req.query.page) || 1;
                const limit = 10;
                const skip = (page - 1) * limit;

                const totalcount = await guidesCollection.estimatedDocumentCount({});

                const applications = await guidesCollection.find()
                    .skip(skip)
                    .limit(limit)
                    .toArray();

                res.send({ applications, totalcount });
            } catch (err) {
                console.error("Failed to fetch guide applications:", error);
                res.status(500).send({ message: 'Failed to fetch applications.' });
            }
        })



        // 2. Accept an application: Change user role to 'guide' and delete the application

        app.patch('/guide-applications/accept/:id', verifyToken, verifyAdmin, async (req, res) => {
            try {
                const applicationId = req.params.id;
                const { applicantEmail } = req.body;
                if (!applicantEmail) {
                    return res.status(400).send({ message: 'Applicant email is required.' });
                }

                // Step 1: Find the application to get the details
                const application = await guidesCollection.findOne({ _id: new ObjectId(applicationId) });

                if (!application) {
                    return res.status(404).send({ message: 'Application not found.' });
                }

                // Step 2: Find the user in travellersCollection and update their role and details
                const userFilter = { email: applicantEmail };
                const updateDoc = {
                    $set: {
                        role: 'guide',
                        reason: application.reason,
                        photoURL: application.photoURL,
                        experience: application.experience,
                        title: application.title,
                    }
                };
                const updateUserResult = await travellersCollection.updateOne(userFilter, updateDoc);
                if (updateUserResult.matchedCount === 0) {
                    return res.status(404).send({ message: 'Applicant not found in users collection.' });
                }
                // Step 3: Delete the application from guidesCollection
                const applicationFilter = { _id: new ObjectId(applicationId) };
                const deleteResult = await guidesCollection.deleteOne(applicationFilter);
                res.send({ updateUserResult, deleteResult });
            } catch (error) {
                console.error("Failed to accept application:", error);
                res.status(500).send({ message: 'Failed to accept application.' });
            }
        });





        app.delete('/guide-applications/reject/:id', verifyToken, verifyAdmin, async (req, res) => {
            try {
                const applicationId = req.params.id;
                const filter = { _id: new ObjectId(applicationId) };
                const result = await guidesCollection.deleteOne(filter);
                res.send(result);
            } catch (error) {
                console.error("Failed to reject application:", error);
                res.status(500).send({ message: 'Failed to reject application.' });
            }

        })


        // Get the total number of bookings for a specific user
        app.get('/bookings/count/:email', async (req, res) => {
            try {
                const email = req.params.email;
                if (!email) {
                    return res.status(400).send({ message: 'Email parameter is required!' });
                }

                const query = { email: email };
                const count = await bookingsCollection.countDocuments(query);

                res.send({ count })
            } catch (err) {
                console.error('Failed to get booking count', err);
                res.status(500).send({ message: 'Failed to get booking count.' });
            }
        })






        // Send a ping to confirm a successful connection
        // await client.db("admin").command({ ping: 1 });
        console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } finally {

    }
}
run().catch(console.dir);



app.get('/', (req, res) => {
    res.send('Welcome to Touristica API');
})

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
})