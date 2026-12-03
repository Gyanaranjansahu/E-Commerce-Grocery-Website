import { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  getuser,
  getItems,
  getWishList,
  getAdmin,
  logout,
  Login,
  addtoCart,
  Cartupdate,
  deleteItem,
  Getcart,
  toogleWishlist,
} from "../services/api.js";

export const GlobalContext = createContext();

const isObjectId = (id) => /^[a-f\d]{24}$/i.test(String(id || ""));

export function Global({ children }) {
  // 1. Admin state
  const [adminData, setAdminData] = useState(null);
  const [adminRefresh, setAdminRefresh] = useState(false);

  // 2. User state
  const [user, setUser] = useState(null);
  const [refresh, setRefresh] = useState(true);

  // 3. Product state
  const [product, setProduct] = useState([]);
  const [productLoading, setProductLoading] = useState(false);

  // 4. Wishlist state (always normalized to an array)
  const [wishdata, setWishdata] = useState([]);
  const [loadWish, setLoadwish] = useState(false);

  // 5. Cart state
  const [cart, setCart] = useState([]);
  const [cartLoading, setCartLoading] = useState(false);
  const [total, setTotal] = useState(0);

  // Flexible ID resolver for products & cart items
  const getItemId = (item) => {
    if (!item) return null;
    if (typeof item === "string") return item;
    return item.productId?._id || item.productId || item._id || item.id;
  };

  // Normalize cart products array
  const extractCartProducts = (res) => {
    const raw =
      res?.data?.products ||
      res?.cart?.products ||
      (Array.isArray(res?.data) ? res.data : []);
    return Array.isArray(raw) ? raw.filter((item) => item && item.productId) : [];
  };

  // Normalize wishlist products array
  const extractWishlistProducts = (res) => {
    const rawWish = res?.wish || res?.wishlist || res?.data || res;
    const rawList = Array.isArray(rawWish)
      ? rawWish
      : Array.isArray(rawWish?.products)
        ? rawWish.products
        : [];
    return rawList.filter((item) => item && (item.productId || item._id));
  };

  // Fetch Cart (for authenticated users)
  const fetchCart = useCallback(async () => {
    try {
      setCartLoading(true);
      const res = await Getcart();
      const products = extractCartProducts(res);
      setCart(products);
      setTotal(products.length);
      return products;
    } catch {
      setCart([]);
      setTotal(0);
      return [];
    } finally {
      setCartLoading(false);
    }
  }, []);

  // Fetch Admin Details (only if admin)
  const admins = useCallback(async () => {
    try {
      setAdminRefresh(true);
      const data = await getAdmin();
      setAdminData(data);
      return data;
    } catch {
      setAdminData(null);
      return null;
    } finally {
      setAdminRefresh(false);
    }
  }, []);

  // Fetch Wishlist
  const getWishlist = useCallback(async () => {
    try {
      setLoadwish(true);
      const res = await getWishList();
      const wishProducts = extractWishlistProducts(res);
      setWishdata(wishProducts);
      return wishProducts;
    } catch {
      setWishdata([]);
      return [];
    } finally {
      setLoadwish(false);
    }
  }, []);

  // Check Current Authenticated User
  const curr_user = useCallback(async () => {
    try {
      setRefresh(true);
      const data = await getuser();
      const currentUser = data?.user || (data?.email ? data : null);

      if (currentUser) {
        setUser(currentUser);
        const pendingLoads = [fetchCart(), getWishlist()];
        if (currentUser.role === "admin") {
          pendingLoads.push(admins());
        }
        await Promise.all(pendingLoads);
        return currentUser;
      } else {
        setUser(null);
        setCart([]);
        setWishdata([]);
        setTotal(0);
        return null;
      }
    } catch {
      setUser(null);
      setCart([]);
      setWishdata([]);
      setTotal(0);
      return null;
    } finally {
      setRefresh(false);
    }
  }, [fetchCart, getWishlist, admins]);

  // Fetch Public Products
  const fetchProducts = useCallback(async () => {
    try {
      setProductLoading(true);
      const res = await getItems();
      const products = res?.data || (Array.isArray(res) ? res : []);
      setProduct(products);
      return products;
    } catch {
      setProduct([]);
      return [];
    } finally {
      setProductLoading(false);
    }
  }, []);

  // Centralized Simple Login Action
  const loginUser = async (credentials) => {
    const res = await Login(credentials);
    const loggedInUser = await curr_user();
    return { res, user: loggedInUser };
  };

  // Centralized Simple Logout Action
  const handleUserLogout = async () => {
    try {
      await logout();
    } catch (error) {
      console.error("Logout error:", error?.message || error);
    } finally {
      setUser(null);
      setCart([]);
      setWishdata([]);
      setTotal(0);
      setAdminData(null);
    }
  };

  // ========================================================
  // Unified Cart Handlers (Auth-checked + Optimistic Updates)
  // ========================================================
  const addToCart = async (productItem, quantity = 1) => {
    if (!user) {
      throw new Error("Please sign in to add items to your basket.");
    }

    const productId = getItemId(productItem);
    if (!productId || !isObjectId(productId)) {
      throw new Error("This catalog item is currently unavailable for cart.");
    }

    const safeQty = Math.max(1, Number(quantity) || 1);
    const previousCart = [...cart];

    // Optimistic UI update
    const currentItems = Array.isArray(cart) ? cart : [];
    const exists = currentItems.find(
      (item) => String(getItemId(item)) === String(productId)
    );
    const nextCart = exists
      ? currentItems.map((item) =>
          String(getItemId(item)) === String(productId)
            ? { ...item, quantity: (item.quantity || 1) + safeQty }
            : item
        )
      : [...currentItems, { productId: productItem, quantity: safeQty }];

    setCart(nextCart);
    setTotal(nextCart.length);

    try {
      const res = await addtoCart(productId, safeQty);
      if (res?.cart?.products) {
        const synced = extractCartProducts(res);
        setCart(synced);
        setTotal(synced.length);
      }
    } catch (err) {
      setCart(previousCart);
      setTotal(previousCart.length);
      throw err;
    }
  };

  const updateCartQuantity = async (productId, nextQuantity) => {
    if (!user) {
      throw new Error("Please sign in to update your basket.");
    }
    if (nextQuantity <= 0) {
      return removeFromCart(productId);
    }

    const previousCart = [...cart];

    setCart((prev) => {
      const items = Array.isArray(prev) ? prev : [];
      return items.map((item) =>
        String(getItemId(item)) === String(productId)
          ? { ...item, quantity: nextQuantity }
          : item
      );
    });

    try {
      await Cartupdate(productId, nextQuantity);
    } catch (err) {
      setCart(previousCart);
      throw err;
    }
  };

  const removeFromCart = async (productId) => {
    if (!user) {
      throw new Error("Please sign in to update your basket.");
    }

    const previousCart = [...cart];

    setCart((prev) => {
      const items = Array.isArray(prev) ? prev : [];
      const updated = items.filter(
        (item) => String(getItemId(item)) !== String(productId)
      );
      setTotal(updated.length);
      return updated;
    });

    try {
      await deleteItem(productId);
    } catch (err) {
      setCart(previousCart);
      setTotal(previousCart.length);
      throw err;
    }
  };

  // ========================================================
  // Unified Wishlist Toggle Handler (Synced Across All Pages)
  // ========================================================
  const toggleWishlist = async (productItem) => {
    if (!user) {
      throw new Error("Please sign in to save items to your wishlist.");
    }

    const productId = getItemId(productItem);
    if (!productId || !isObjectId(productId)) {
      throw new Error("This catalog item cannot be wishlisted right now.");
    }

    const res = await toogleWishlist(productId);
    await getWishlist();
    const removed = res?.message?.toLowerCase().includes("removed");
    return { added: !removed, message: res?.message };
  };

  // Initial Load: check session and load catalog
  useEffect(() => {
    curr_user();
    fetchProducts();
  }, [curr_user, fetchProducts]);

  return (
    <GlobalContext.Provider
      value={{
        // Auth state & actions
        user,
        setUser,
        refresh,
        isAuthenticated: !!user,
        isAdmin: user?.role === "admin" || adminData?.admin?.role === "admin",
        curr_user,
        loginUser,
        handleUserLogout,

        // Admin state
        adminData,
        setAdminData,
        adminRefresh,
        admins,

        // Product state
        product,
        setProduct,
        productLoading,
        fetchProducts,

        // Cart state & simplified actions
        cart,
        setCart,
        cartLoading,
        total,
        setTotal,
        fetchCart,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        getItemId,

        // Wishlist
        wishdata,
        loadWish,
        getWishlist,
        removeFromWishlist: toggleWishlist,
        toggleWishlist,
      }}
    >
      {children}
    </GlobalContext.Provider>
  );
}

// Custom hook for flexible and simple component consumption
export const useApp = () => useContext(GlobalContext);
export default Global;
