import { useState } from "react";
import {
  Login,
  signup,
  logout,
  sendOtp,
  verifyOtp,
  changePassword,
  addtoCart,
  Cartupdate,
  deleteItem,
  toogleWishlist,
  create,
} from "./api.js";

// Simple custom hook that wraps API calls with a shared `loading` state.
export default function Costume() {
  const [loading, setLoading] = useState(false);

  const runAction = async (fn) => {
    setLoading(true);
    try {
      return await fn();
    } finally {
      setLoading(false);
    }
  };

  return {
    loading,
    handleSignup: (data) => runAction(() => signup(data)),
    handleLogin: (data) => runAction(() => Login(data)),
    handleLogout: () => runAction(() => logout()),
    handleSendOtp: (email) => runAction(() => sendOtp(email)),
    handleVerifyOtp: (data) => runAction(() => verifyOtp(data)),
    handleChangePassword: (data) => runAction(() => changePassword(data)),
    handleCart: (productId, qty = 1) => runAction(() => addtoCart(productId, qty)),
    handleCartUpdate: (productId, qty) => runAction(() => Cartupdate(productId, qty)),
    handleDeleteItem: (productId) => runAction(() => deleteItem(productId)),
    handleWish: (productId) => runAction(() => toogleWishlist(productId)),
    handleCreate: (data) => runAction(() => create(data)),
  };
}
