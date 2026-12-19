// Profile → Email: connect an email so you can log in or reset your password with an emailed code.
import React from "react";
import { Alert } from "react-native";
import ConnectEmail from "../components/auth/ConnectEmail";

const LinkEmailScreen = ({ navigation }: any) => (
  <ConnectEmail
    onBack={() => navigation.goBack()}
    onDone={() => {
      navigation.goBack();
      Alert.alert("Email connected", "You can now log in or reset your password with a code sent to your email.");
    }}
  />
);

export default LinkEmailScreen;
