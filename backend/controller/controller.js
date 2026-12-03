import UserModel from "../model/userModel.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import OtpModel from "../model/otpSchema.js";
import sendEmail from "../config/mail.js";
import CartModel from "../model/cartSchema.js";
import uploadToCloud from "../config/uploadtocloud.js";
import fs from "fs";
import ProductModel from "../model/product.js";
import wishlistModel from "../model/wishlistModel.js";
import Order from "../model/orderSchema.js";
import {
  createRazorpayOrder,
  getRazorpayKeyId,
  verifyRazorpaySignature,
} from "../config/razorpay.js";
class HandleController {
  static Register = async (req, res, next) => {
    try {
      let { name, email, password, phone, landmark, area, pin, flat, city } =
        req.body;
      console.log("Request Body:", req.body);

      // Support either 'landmark' or 'area' from frontend
      const finalLandmark = landmark || area;

      if (
        !name ||
        !email ||
        !password ||
        !phone ||
        !finalLandmark ||
        !pin ||
        !flat ||
        !city
      ) {
        return res.status(400).json({ message: "All fields are required" });
      }

      if (!req.file) {
        return res.status(400).json({
          message: "Profile photo Required",
        });
      }

      // Get local file path from Multer
      const profileImagePath = req.file.path;

      // Upload to Cloudinary
      const imgurl = await uploadToCloud(profileImagePath, "profile");

      // Clean up temporary local file from /uploads folder
      try {
        if (fs.existsSync(profileImagePath)) {
          fs.unlinkSync(profileImagePath);
        }
      } catch (cleanupErr) {
        console.warn("Failed to delete temp file:", cleanupErr.message);
      }

      // Check admin role
      const admin = await UserModel.findOne({ role: "admin" });
      if (!admin && process.env.ADMIN_EMAIL) {
        const adminPass = process.env.ADMIN_PASSWORD || "admin123";
        let hashedAdminPassword = await bcrypt.hash(adminPass, 10);
        let Admin = new UserModel({
          name: "Admin",
          email: process.env.ADMIN_EMAIL,
          password: hashedAdminPassword,
          profileImage:
            "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_960_720.png",
          phone: "+917846813554",
          role: "admin",
          flat: "HQ",
          landmark: "HQ",
          city: "HQ",
          pin: "000000",
        });
        await Admin.save();
      }

      let user = await UserModel.findOne({ email: email });
      if (user) {
        return res.status(400).json({ message: "User already exists" });
      }

      let hashedPassword = await bcrypt.hash(password, 10);
      let newUser = new UserModel({
        name,
        email,
        password: hashedPassword,
        profileImage: imgurl, // Saved as Cloudinary secure_url
        phone,
        landmark: finalLandmark,
        pin,
        city,
        flat,
      });

      await newUser.save();
      return res.status(201).json({ message: "User registered successfully" });
    } catch (err) {
      console.error("Register Error:", err);
      next(err);
    }
  };

static Login = async (req, res, next) => {
  let { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      message: "All fields are required"
    });
  }

  try {
    let user = await UserModel.findOne({ email });

    if (!user) {
      return res.status(400).json({
        message: "User not found"
      });
    }

    let isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(400).json({
        message: "Invalid password"
      });
    }

    const payload = {
      email: user.email,
      id: user._id,
      _id: user._id,
      role: user.role
    };

    const Access_generateToken = jwt.sign(
      payload,
      process.env.ACCESS_SECRET_TOKEN,
      { expiresIn: "15m" }
    );

    const Refresh_generateToken = jwt.sign(
      payload,
      process.env.REFRESH_SECRET_TOKEN,
      { expiresIn: "7d" }
    );

    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    const cookieOptions = {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
    };

    res.cookie("Access_token", Access_generateToken, {
      ...cookieOptions,
      maxAge: 15 * 60 * 1000
    });

    res.cookie("Refresh_token", Refresh_generateToken, {
      ...cookieOptions,
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    return res.status(200).json({
      message: "Login successful",
      success: true
    });

  } catch (err) {
    next(err);
  }
};



static Refresh = async (req, res, next) => {
  try {
    let Refresh_token = req.cookies.Refresh_token;

    if (!Refresh_token) {
      return res.status(401).json({
        message: "Refresh token not found. Please login again"
      });
    }

    let verify = jwt.verify(
      Refresh_token,
      process.env.REFRESH_SECRET_TOKEN
    );

    if (!verify) {
      return res.status(401).json({
        message: "Session expired. Please login again"
      });
    }

    // Generate new Access Token
    let Access_token = jwt.sign(
      {
        email: verify.email,
        id: verify.id || verify._id,
        _id: verify._id || verify.id,
        role: verify.role
      },
      process.env.ACCESS_SECRET_TOKEN,
      { expiresIn: "15m" }
    );

    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    res.cookie("Access_token", Access_token, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
      maxAge: 15 * 60 * 1000
    });

    return res.status(200).json({
      message: "Access token generated successfully",
      success: true
    });

  } catch (error) {
    if (error.name === "TokenExpiredError" ||
        error.name === "JsonWebTokenError") {
      return res.status(401).json({
        message: "Session expired. Please login again",
        success: false
      });
    }

    next(error);
  }
};



  static GenerateOtp = async (req, res, next) => {
    try {
      const { email } = req.body;

      // 1. Validation check
      if (!email) {
        return res.status(400).json({
          success: false,
          message: "Email is required",
        });
      }
      const existingUser = await UserModel.findOne({ email });
      if (!existingUser) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      // 2. Generate 5-digit OTP
      const otp = Math.floor(100000 + Math.random() * 900000).toString();

      // 3. Expiration time (3 minutes from now)
      const timeOtp = new Date(Date.now() + 3 * 60 * 1000);

      // 4. Hash the OTP (Must use await)
      const bcryptOtp = await bcrypt.hash(otp, 10);

      // 5. Store in database
      await OtpModel.create({
        email: email,
        otp: bcryptOtp, // Pass the hashed value here
        expiresAt: timeOtp,
      });

      // 6. Send the plain-text OTP via email
      try {
        await sendEmail(email, otp);
      } catch (mailError) {
        console.error("[GenerateOtp Error]:", mailError.message);
        return res.status(500).json({
          success: false,
          message: "Failed to send OTP email. Please ensure EMAIL_USER and EMAIL_PASS are configured.",
        });
      }

      return res.status(200).json({
        success: true,
        message: "OTP sent successfully to " + email,
      });
    } catch (error) {
      next(error);
    }
  };

  static VerifyOtp = async (req, res, next) => {
      try {
        const { email, otp } = req.body;

        if (!email || !otp) {
          return res.status(400).json({
            success: false,
            message: "Email and OTP are required",
          });
        }

        // Find the latest OTP for this email
        const findUser = await OtpModel.findOne({ email }).sort({ createdAt: -1 });

        if (!findUser) {
          return res.status(404).json({
            success: false,
            message: "OTP request not found or expired",
          });
        }

        // Check Expiry using expiresAt
        if (new Date() > new Date(findUser.expiresAt)) {
          await OtpModel.deleteOne({ _id: findUser._id });
          return res.status(400).json({
            success: false,
            message: "OTP has expired",
          });
        }

        // Compare Hashes (Must use await)
        const matching = await bcrypt.compare(otp.toString(), findUser.otp);
        if (!matching) {
          return res.status(400).json({
            success: false,
            message: "Invalid OTP",
          });
        }
        // let token=await jwt.sign({_id:findUser._id,user:findUser.email,role:findUser.role},"hifdub.089hjkfmol")
        // res.cookie("token",token )

        // Cleanup used OTP from database
        await OtpModel.deleteOne({ _id: findUser._id });

        return res.status(200).json({
          success: true,
          message: "OTP verified successfully",
        });
      } catch (error) {
        next(error);
      }
    };


 
static Logout = async (req, res) => {
  try {
    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    const cookieOptions = {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax"
    };
    res.clearCookie("Access_token", cookieOptions);
    res.clearCookie("Refresh_token", cookieOptions);
    return res.status(200).json({
      message: "Logged out successfully",
      success: true
    });
  } catch (error) {
    return res.status(500).json({
      message: "Logout failed",
      success: false
    });
  }
};

static changePassword = async (req, res) => {
  try {
    let { email, newPassword } = req.body;

    let isExist = await UserModel.findOne({ email });

    if (!isExist) {
      return res.status(404).json({
        message: "User not exist",
        success: false
      });
    }

    let hashpass = await bcrypt.hash(newPassword, 10);

    await UserModel.updateOne(
      { email },
      { $set: { password: hashpass } }
    );

    return res.status(200).json({
      message: "Password Updated Successfully",
      success: true
    });

  } catch (error) {
    return res.status(500).json({
      message: "Internal Server Error",
      success: false
    });
  }
};
 
 static GetUser = async (req, res, next) => {
    try {
      const userId = req.user?._id || req.user?.id;
      const user = await UserModel.findById(userId).select(
        "-password -__v -createdAt -updatedAt"
      );
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      return res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  };

static AddtoCart = async (req, res, next) => {
  try {
    const { productId } = req.body;
    const quantity = Math.max(1, Number(req.body.quantity) || 1);

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: "Valid Product ID is required" });
    }

    const userId = req.user?._id || req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    // Check product exists in database
    const productExists = await ProductModel.findById(productId);
    if (!productExists) {
      return res.status(404).json({ success: false, message: "Product not found in database" });
    }

    let cart = await CartModel.findOne({ userId });

    if (cart) {
      cart.products = cart.products.filter((p) => p && p.productId);
      const exist = cart.products.find(
        (product) => product.productId.toString() === String(productId)
      );

      if (exist) {
        exist.quantity = (exist.quantity || 1) + quantity;
      } else {
        cart.products.push({ productId, quantity });
      }

      await cart.save();
    } else {
      cart = await CartModel.create({
        userId,
        products: [{ productId, quantity }],
      });
    }

    await cart.populate("products.productId");
    return res.status(200).json({ success: true, message: "Product added to cart", cart });
  } catch (err) {
    next(err);
  }
};

  static viewCart = async (req, res, next) => {
    try {
      const userId = req.user?._id || req.user?.id;
      const cart = await CartModel.findOne({ userId }).populate(
        "products.productId",
      );
      if (!cart) {
        return res.status(200).json({ success: true, data: { products: [] } });
      }
      cart.products = cart.products.filter((p) => p && p.productId);
      return res.status(200).json({
        success: true,
        data: cart,
      });
    } catch (err) {
      next(err);
    }
  };

  static removeFromCart = async (req, res, next) => {
    try {
      const { productId } = req.body;
      const userId = req.user?._id || req.user?.id;
      if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({ message: "Valid Product id is required" });
      }
      const cart = await CartModel.findOne({ userId });
      if (!cart) {
        return res.status(404).json({ message: "Cart not found" });
      }
      const exist = cart.products.find(
        (product) => product?.productId && product.productId.toString() === String(productId),
      );
      if (!exist) {
        return res.status(404).json({ message: "Product not found in cart" });
      }
      cart.products = cart.products.filter(
        (product) => product?.productId && product.productId.toString() !== String(productId),
      );
      await cart.save();
      return res.status(200).json({ success: true, message: "Product removed from cart" });
    } catch (err) {
      next(err);
    }
  };

  static clearCart = async (req, res, next) => {
    try {
      const userId = req.user?._id || req.user?.id;
      const cart = await CartModel.findOne({ userId });
      if (!cart) {
        return res.status(200).json({ message: "Cart cleared" });
      }
      cart.products = [];
      await cart.save();
      return res.status(200).json({ message: "Cart cleared" });
    } catch (err) {
      next(err);
    }
  };

  static updateCart = async (req, res, next) => {
    try {
      const { productId, quantity } = req.body;
      const userId = req.user?._id || req.user?.id;
      if (!productId || !mongoose.Types.ObjectId.isValid(productId) || !quantity) {
        return res.status(400).json({ message: "Valid product ID and quantity are required" });
      }
      const cart = await CartModel.findOne({ userId });
      if (!cart) {
        return res.status(404).json({ message: "Cart not found" });
      }
      const exist = cart.products.find(
        (product) => product?.productId && product.productId.toString() === String(productId),
      );
      if (!exist) {
        return res.status(404).json({ message: "Product not found in cart" });
      }
      exist.quantity = Math.max(1, Number(quantity) || 1);
      await cart.save();
      return res.status(200).json({ success: true, message: "Cart updated" });
    } catch (err) {
      next(err);
    }
  };

  static createProduct = async (req, res, next) => {
    try {
      const { name, description, price, category, image, quantity } = req.body;
      let data = await ProductModel.create({
        name,
        description,
        price,
        category,
        image,
        quantity,
      });

      return res.status(200).json({
        message: "Item Added",
      });
    } catch (error) {
      next(error);
    }
  };

  static getAdmin = async (req, res, next) => {
    try {
      let admin_id = req.user._id;
      let find = await UserModel.findById({ _id: admin_id }).select("-password");
      if (!find || find.role !== "admin") {
        return res.status(403).json({ message: "Access denied" });
      }
      return res.status(200).json({
        message: "admin",
       admin:  find,
      });
    } catch (error) {
      next(error);
    }
  };

static viewProduct = async (req, res, next) => {
    try {
      const products = await ProductModel.find({})
console.log(products);

      return res.status(200).json({
        success: true,
        count: products.length,
        data: products,
        message: "Products fetched successfully",
      });
    } catch (error) {
      next(error);
    }
  };



  static WishList = async (req, res, next) => {
  try {
    const { productId } = req.body;
    const userId = req.user?._id || req.user?.id;

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: "Valid Product ID is required" });
    }

    // 1. First verify the product exists inside the Product database
    const productExists = await ProductModel.findById(productId);
    if (!productExists) {
      return res.status(404).json({ success: false, message: "Product not found in database" });
    }

    // 2. Find user's wishlist in database
    let wishlist = await wishlistModel.findOne({ userId });

    // If user doesn't have a wishlist yet, create one with this product
    if (!wishlist) {
      wishlist = await wishlistModel.create({
        userId,
        products: [{ productId }],
      });
      await wishlist.populate("products.productId");

      return res.status(201).json({
        success: true,
        added: true,
        message: "Added to Wishlist",
        wishlist,
      });
    }

    // 3. Check if item is already in wishlist (also removes any duplicate entries cleanly)
    const seen = new Set();
    const updatedProducts = [];
    let isDuplicate = false;

    for (const item of wishlist.products) {
      const id = item?.productId?.toString();
      if (!id) continue;

      if (id === String(productId)) {
        isDuplicate = true; // Found in database wishlist -> remove it
        continue;
      }

      if (!seen.has(id)) {
        seen.add(id);
        updatedProducts.push(item);
      }
    }

    if (isDuplicate) {
      wishlist.products = updatedProducts;
    } else {
      wishlist.products = [...updatedProducts, { productId }];
    }

    await wishlist.save();
    await wishlist.populate("products.productId");

    return res.status(200).json({
      success: true,
      added: !isDuplicate,
      message: isDuplicate ? "Removed from Wishlist" : "Added to Wishlist",
      wishlist,
    });
  } catch (error) {
    next(error);
  }
};

static getCart = async (req, res, next) => {
  try {
    const id = req.user?._id;

    if (!id) {
      return res.status(401).json({
        message: "Unauthorized: Invalid credentials",
      });
    }

    // Use findOne to return a single document or null
    const cart = await CartModel.findOne({ userId: id })
      .populate("products.productId")
      .lean();

    // Check if the cart doesn't exist or has no products
    if (!cart || cart.products.length === 0) {
      return res.status(200).json({
        message: "Cart is empty",
        cart: cart || { products: [] },
      });
    }

    return res.status(200).json({
      cart,
    });
  } catch (error) {
    next(error);
  }
};
static getWish = async (req, res, next) => {
  try {
    const userId = req.user?._id || req.user?.id;

    const wish = await wishlistModel
      .findOne({ userId })
      .populate("products.productId");

    if (!wish) {
      return res.status(200).json({
        success: true,
        message: "No wishlist found",
        wish: { products: [] }
      });
    }

    wish.products = wish.products.filter((item) => item && item.productId);

    return res.status(200).json({
      success: true,
      wish,
      message: "wishlist"
    });
  } catch (error) {
    next(error);
  }
};


static deleteWish = async (req, res, next) => {
  try {
    const { productId } = req.body;
    const userId = req.user?._id || req.user?.id;

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: "Valid productId is required"
      });
    }

    const updatedWishlist = await wishlistModel.findOneAndUpdate(
      { userId },
      { $pull: { products: { productId } } },
      { new: true }
    ).populate("products.productId");

    if (!updatedWishlist) {
      return res.status(404).json({
        success: false,
        message: "Wishlist not found for this user"
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product removed from wishlist successfully",
      wishlist: updatedWishlist
    });

  } catch (error) {
    next(error);
  }
};

  static createPaymentOrder = async (req, res, next) => {
    try {
      const userId = req.user._id || req.user.id;
      const shippingAddress = req.body?.shippingAddress;
      const address = {
        name: String(shippingAddress?.name || "").trim(),
        phone: String(shippingAddress?.phone || "").trim(),
        address: String(shippingAddress?.address || "").trim(),
        city: String(shippingAddress?.city || "").trim(),
        state: String(shippingAddress?.state || "Odisha").trim(),
        pincode: String(shippingAddress?.pincode || "").trim(),
      };

      if (!address.name || !address.phone || !address.address || !address.city || !address.pincode) {
        return res.status(400).json({
          success: false,
          message: "Complete the required delivery address fields.",
        });
      }

      const cart = await CartModel.findOne({ userId }).populate("products.productId");
      if (!cart?.products?.length) {
        return res.status(400).json({
          success: false,
          message: "Your basket is empty.",
        });
      }

      const products = [];
      for (const item of cart.products) {
        const product = item.productId;
        const price = Number(product?.price);
        if (
          !product?._id ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          !Number.isFinite(price) ||
          price < 0
        ) {
          return res.status(400).json({
            success: false,
            message: "A basket item is no longer available. Refresh your basket and try again.",
          });
        }

        products.push({
          product: product._id,
          quantity: item.quantity,
          price,
        });
      }

      const subtotal = products.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
      );
      if (subtotal <= 0) {
        return res.status(400).json({
          success: false,
          message: "The basket total must be greater than zero.",
        });
      }

      const delivery = subtotal > 500 ? 0 : 40;
      const totalAmount = Number((subtotal + delivery).toFixed(2));
      const amount = Math.round(totalAmount * 100);
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        return res.status(400).json({
          success: false,
          message: "The payment amount is invalid.",
        });
      }

      const razorpayOrder = await createRazorpayOrder({
        amount,
        currency: "INR",
        receipt: `order_${Date.now()}`,
      });

      await Order.create({
        user: userId,
        products,
        totalAmount,
        shippingAddress: address,
        paymentMethod: "RAZORPAY",
        paymentStatus: "PENDING",
        razorpayOrderId: razorpayOrder.id,
        orderStatus: "PAYMENT_PENDING",
      });

      return res.status(201).json({
        success: true,
        keyId: getRazorpayKeyId(),
        subtotal,
        delivery,
        totalAmount,
        razorpayOrder: {
          id: razorpayOrder.id,
          amount: razorpayOrder.amount,
          currency: razorpayOrder.currency,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  static verifyPayment = async (req, res, next) => {
    try {
      const userId = req.user._id || req.user.id;
      const {
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature,
      } = req.body || {};

      if (
        ![razorpayOrderId, razorpayPaymentId, razorpaySignature].every(
          (value) => typeof value === "string" && value.length > 0
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Payment verification details are incomplete.",
        });
      }

      const order = await Order.findOne({
        user: userId,
        razorpayOrderId,
      });
      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Payment order was not found.",
        });
      }

      if (!verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
        return res.status(400).json({
          success: false,
          message: "Payment verification failed.",
        });
      }

      if (order.paymentStatus === "PAID") {
        if (order.razorpayPaymentId !== razorpayPaymentId) {
          return res.status(409).json({
            success: false,
            message: "This order has already been paid.",
          });
        }
      } else {
        order.paymentStatus = "PAID";
        order.razorpayPaymentId = razorpayPaymentId;
        order.orderStatus = "PLACED";
        await order.save();
      }

      await CartModel.findOneAndUpdate(
        { userId },
        { $set: { products: [] } }
      );

      return res.status(200).json({
        success: true,
        message: "Payment verified and order placed.",
        order,
      });
    } catch (error) {
      next(error);
    }
  };

  static getMyOrders = async (req, res, next) => {
    try {
      const userId = req.user._id || req.user.id;
      const orders = await Order.find({ user: userId })
        .populate("products.product")
        .sort({ createdAt: -1 });

      return res.status(200).json({
        success: true,
        orders,
      });
    } catch (error) {
      next(error);
    }
  };

  static getAllOrders = async (req, res, next) => {
    try {
      const orders = await Order.find({})
        .populate("user", "name email phone")
        .populate("products.product")
        .sort({ createdAt: -1 });

      return res.status(200).json({
        success: true,
        orders,
      });
    } catch (error) {
      next(error);
    }
  };

  static updateOrderStatus = async (req, res, next) => {
    try {
      const { orderId, orderStatus } = req.body;
      const allowedStatuses = [
        "PAYMENT_PENDING",
        "PLACED",
        "CONFIRMED",
        "SHIPPED",
        "DELIVERED",
        "CANCELLED",
      ];

      if (!allowedStatuses.includes(orderStatus)) {
        return res.status(400).json({
          success: false,
          message: "Invalid order status.",
        });
      }

      const order = await Order.findById(orderId);
      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found.",
        });
      }

      if (
        orderStatus === "PAYMENT_PENDING" &&
        order.orderStatus !== "PAYMENT_PENDING"
      ) {
        return res.status(400).json({
          success: false,
          message: "Payment pending is not a valid status change.",
        });
      }

      if (
        order.paymentMethod === "RAZORPAY" &&
        order.paymentStatus !== "PAID" &&
        !["PAYMENT_PENDING", "CANCELLED"].includes(orderStatus)
      ) {
        return res.status(409).json({
          success: false,
          message: "Payment must be completed before processing this order.",
        });
      }

      order.orderStatus = orderStatus;
      await order.save();

      return res.status(200).json({
        success: true,
        message: "Order status updated",
        order,
      });
    } catch (error) {
      next(error);
    }
  };

  static getAllUsers = async (req, res, next) => {
    try {
      const users = await UserModel.find({}).select("-password").sort({ createdAt: -1 });
      return res.status(200).json({
        success: true,
        users,
      });
    } catch (error) {
      next(error);
    }
  };

  static deleteProduct = async (req, res, next) => {
    try {
      const { productId } = req.body;
      await ProductModel.findByIdAndDelete(productId);
      return res.status(200).json({
        success: true,
        message: "Product deleted successfully",
      });
    } catch (error) {
      next(error);
    }
  };
}

export default HandleController;
