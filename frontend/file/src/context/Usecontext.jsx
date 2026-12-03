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

export function Global({ children }) {
  const [user, setUser] = useState(null);
  const [adminData, setAdminData] = useState(null);
  const [refresh, setRefresh] = useState(true);
  const [adminRefresh, setAdminRefresh] = useState(false);

  const [product, setProduct] = useState([]);
  const [productLoading, setProductLoading] = useState(false);

  const [cart, setCart] = useState([]);
  const [cartLoading, setCartLoading] = useState(false);
  const [total, setTotal] = useState(0);

  const [wishdata, setWishdata] = useState([]);
  const [loadWish, setLoadwish] = useState(false);

  // Get product ID cleanly regardless of populated object or string
  const getItemId = (item) => {
    if (!item) return null;
    if (typeof item === "string") return item;
    return item.productId?._id || item.productId || item._id || item.id;
  };

  // Load user's cart from backend
  const fetchCart = useCallback(async () => {
    setCartLoading(true);
    try {
      const res = await Getcart();
      const items = res?.data?.products || res?.cart?.products || [];
      const validItems = Array.isArray(items) ? items.filter((i) => i && i.productId) : [];
      setCart(validItems);
      setTotal(validItems.length);
      return validItems;
    } catch {
      setCart([]);
      setTotal(0);
      return [];
    } finally {
      setCartLoading(false);
    }
  }, []);

  // Load user's wishlist from backend
  const getWishlist = useCallback(async () => {
    setLoadwish(true);
    try {
      const res = await getWishList();
      const items = res?.wish?.products || res?.wishlist?.products || [];
      const validItems = Array.isArray(items) ? items.filter((i) => i && i.productId) : [];
      setWishdata(validItems);
      return validItems;
    } catch {
      setWishdata([]);
      return [];
    } finally {
      setLoadwish(false);
    }
  }, []);

  // Load admin profile if user is admin
  const admins = useCallback(async () => {
    setAdminRefresh(true);
    try {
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

  // Check active session and load user, cart, and wishlist
  const curr_user = useCallback(async () => {
    setRefresh(true);
    try {
      const data = await getuser();
      const currentUser = data?.user || (data?.email ? data : null);

      if (!currentUser) {
        setUser(null);
        setCart([]);
        setWishdata([]);
        setTotal(0);
        return null;
      }

      setUser(currentUser);
      const tasks = [fetchCart(), getWishlist()];
      if (currentUser.role === "admin") tasks.push(admins());
      await Promise.all(tasks);
      return currentUser;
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

  // Load public product catalog
  const fetchProducts = useCallback(async () => {
    setProductLoading(true);
    try {
      const res = await getItems();
      const products = Array.isArray(res?.data) ? res.data : [];
      setProduct(products);
      return products;
    } catch {
      setProduct([]);
      return [];
    } finally {
      setProductLoading(false);
    }
  }, []);

  // Simple Auth Helpers
  const loginUser = async (credentials) => {
    const res = await Login(credentials);
    const loggedInUser = await curr_user();
    return { res, user: loggedInUser };
  };

  const handleUserLogout = async () => {
    try {
      await logout();
    } catch (err) {
      console.error("Logout error:", err?.message);
    } finally {
      setUser(null);
      setAdminData(null);
      setCart([]);
      setWishdata([]);
      setTotal(0);
    }
  };

  // Simple Cart Actions (directly synced with backend DB)
  const addToCart = async (productItem, quantity = 1) => {
    if (!user) throw new Error("Please sign in to add items to your basket.");
    const productId = getItemId(productItem);
    if (!productId) throw new Error("Invalid product.");

    await addtoCart(productId, quantity);
    await fetchCart();
  };

  const updateCartQuantity = async (productId, nextQuantity) => {
    if (!user) throw new Error("Please sign in to update your basket.");
    if (nextQuantity <= 0) {
      return removeFromCart(productId);
    }
    await Cartupdate(productId, nextQuantity);
    await fetchCart();
  };

  const removeFromCart = async (productId) => {
    if (!user) throw new Error("Please sign in to update your basket.");
    await deleteItem(productId);
    await fetchCart();
  };

  // Simple Wishlist Toggle (checks DB & removes duplicate automatically)
  const toggleWishlist = async (productItem) => {
    if (!user) throw new Error("Please sign in to save items to your wishlist.");
    const productId = getItemId(productItem);
    if (!productId) throw new Error("Invalid product.");

    const res = await toogleWishlist(productId);
    await getWishlist();
    return {
      added: res?.added ?? !res?.message?.toLowerCase().includes("removed"),
      message: res?.message,
    };
  };

  useEffect(() => {
    curr_user();
    fetchProducts();
  }, [curr_user, fetchProducts]);

  return (
    <GlobalContext.Provider
      value={{
        user,
        setUser,
        refresh,
        isAuthenticated: !!user,
        isAdmin: user?.role === "admin" || adminData?.admin?.role === "admin",
        curr_user,
        loginUser,
        handleUserLogout,

        adminData,
        setAdminData,
        adminRefresh,
        admins,

        product,
        setProduct,
        productLoading,
        fetchProducts,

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

export const useApp = () => useContext(GlobalContext);
export default Global;
