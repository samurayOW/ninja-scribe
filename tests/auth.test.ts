import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { User, UserCredential } from "firebase/auth";
import i18n from "../src/i18n";

jest.mock("firebase/auth", () => ({
  createUserWithEmailAndPassword: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(),
  updateProfile: jest.fn(),
}));
jest.mock("../src/shared/firebase", () => ({
  auth: { mocked: true },
  app: null,
}));
jest.mock("../src/shared/userProfile", () => ({ saveUserProfile: jest.fn() }));

type AuthMockApi = {
  createUserWithEmailAndPassword: jest.Mock<
    (auth: unknown, email: string, password: string) => Promise<UserCredential>
  >;
  signInWithEmailAndPassword: jest.Mock<
    (auth: unknown, email: string, password: string) => Promise<UserCredential>
  >;
  updateProfile: jest.Mock<
    (user: User, profile: { displayName: string }) => Promise<void>
  >;
  signOut: jest.Mock<(auth: unknown) => Promise<void>>;
};
type ProfileMockApi = {
  saveUserProfile: jest.Mock<(user: User) => Promise<void>>;
};
const authApi = jest.requireMock("firebase/auth") as AuthMockApi;
const profileApi = jest.requireMock(
  "../src/shared/userProfile",
) as ProfileMockApi;
const { getAuthErrorMessage, loginWithEmail, registerWithEmail } =
  jest.requireActual(
    "../src/shared/auth",
  ) as typeof import("../src/shared/auth");
const user = {
  uid: "user-1",
  email: "person@example.com",
  displayName: "Person",
} as User;
const credential = { user } as UserCredential;

describe("authentication flows", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    authApi.createUserWithEmailAndPassword.mockReset();
    authApi.signInWithEmailAndPassword.mockReset();
    authApi.updateProfile.mockReset();
    authApi.signOut.mockReset();
    authApi.signOut.mockResolvedValue(undefined);
    profileApi.saveUserProfile.mockReset();
    profileApi.saveUserProfile.mockResolvedValue(undefined);
  });

  it("registers a user, sets their display name, and saves their profile", async () => {
    authApi.createUserWithEmailAndPassword.mockResolvedValue(credential);
    authApi.updateProfile.mockResolvedValue(undefined);

    await expect(
      registerWithEmail("Person", "person@example.com", "password123"),
    ).resolves.toBe(user);

    expect(authApi.createUserWithEmailAndPassword).toHaveBeenCalledWith(
      { mocked: true },
      "person@example.com",
      "password123",
    );
    expect(authApi.updateProfile).toHaveBeenCalledWith(user, {
      displayName: "Person",
    });
    expect(profileApi.saveUserProfile).toHaveBeenCalledWith(user);
  });

  it("logs in and ensures the user profile exists", async () => {
    authApi.signInWithEmailAndPassword.mockResolvedValue(credential);

    await expect(
      loginWithEmail("person@example.com", "password123"),
    ).resolves.toBe(user);

    expect(authApi.signInWithEmailAndPassword).toHaveBeenCalledWith(
      { mocked: true },
      "person@example.com",
      "password123",
    );
    expect(profileApi.saveUserProfile).toHaveBeenCalledWith(user);
  });

  it("propagates a Firebase sign-in failure without creating a profile", async () => {
    const authError = { code: "auth/invalid-credential" };
    authApi.signInWithEmailAndPassword.mockRejectedValue(authError);

    await expect(
      loginWithEmail("person@example.com", "wrong-password"),
    ).rejects.toBe(authError);
    expect(profileApi.saveUserProfile).not.toHaveBeenCalled();
  });

  it("signs out if profile setup fails after registration", async () => {
    authApi.createUserWithEmailAndPassword.mockResolvedValue(credential);
    authApi.updateProfile.mockResolvedValue(undefined);
    const profileError = new Error("Profile write failed");
    profileApi.saveUserProfile.mockRejectedValue(profileError);

    await expect(
      registerWithEmail("Person", "person@example.com", "password123"),
    ).rejects.toBe(profileError);
    expect(authApi.signOut).toHaveBeenCalledWith({ mocked: true });
  });

  it("maps authentication errors to a safe localized message", () => {
    expect(getAuthErrorMessage({ code: "auth/invalid-credential" })).toBe(
      "Incorrect email address or password.",
    );
    expect(
      getAuthErrorMessage({
        code: "auth/internal-error",
        message: "private SDK detail",
      }),
    ).toBe(i18n.t("errors.request"));
  });
});
