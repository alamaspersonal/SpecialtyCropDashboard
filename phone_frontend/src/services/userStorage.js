/**
 * User Storage Service - Handles user preferences with AsyncStorage
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';

const KEYS = {
    USER_NAME: '@user_name',
    ONBOARDING_COMPLETE: '@onboarding_complete',
    PROFILE_IMAGE: '@profile_image',
};

/**
 * Get the stored user name
 */
export const getUserName = async () => {
    try {
        return await AsyncStorage.getItem(KEYS.USER_NAME);
    } catch (e) {
        console.error('Error getting user name:', e);
        return null;
    }
};

/**
 * Save the user name
 */
export const setUserName = async (name) => {
    try {
        await AsyncStorage.setItem(KEYS.USER_NAME, name);
        return true;
    } catch (e) {
        console.error('Error saving user name:', e);
        return false;
    }
};

// The image picker returns a file in the app's cache, which iOS and Android
// may clear at any time. The picked photo is copied into the documents folder
// and only its file name is stored: the documents folder's absolute path
// changes when iOS updates the app, so a stored full path would go stale.
const PROFILE_FILE_PREFIX = 'profile-';

const isFileName = (value) => !value.includes('/');

/**
 * Get the profile image URI, or null if none is saved or its file is gone.
 */
export const getProfileImage = async () => {
    try {
        const stored = await AsyncStorage.getItem(KEYS.PROFILE_IMAGE);
        if (!stored) return null;
        // Older versions stored the picker's cache URI as-is
        const file = isFileName(stored) ? new File(Paths.document, stored) : new File(stored);
        return file.exists ? file.uri : null;
    } catch (e) {
        console.error('Error getting profile image:', e);
        return null;
    }
};

/**
 * Save a picked image as the profile image (null removes it).
 * Returns the saved image's URI, or null.
 */
export const setProfileImage = async (uri) => {
    try {
        const previous = await AsyncStorage.getItem(KEYS.PROFILE_IMAGE);
        if (!uri) {
            await AsyncStorage.removeItem(KEYS.PROFILE_IMAGE);
            deleteProfileFile(previous);
            return null;
        }
        // A new name each time, so <Image> doesn't show a cached old photo
        const ext = (uri.match(/\.(\w+)$/)?.[1] || 'jpg').toLowerCase();
        const name = `${PROFILE_FILE_PREFIX}${Date.now()}.${ext}`;
        const dest = new File(Paths.document, name);
        new File(uri).copy(dest);
        await AsyncStorage.setItem(KEYS.PROFILE_IMAGE, name);
        if (previous !== name) deleteProfileFile(previous);
        return dest.uri;
    } catch (e) {
        console.error('Error saving profile image:', e);
        return null;
    }
};

function deleteProfileFile(stored) {
    if (!stored || !isFileName(stored) || !stored.startsWith(PROFILE_FILE_PREFIX)) return;
    try {
        const file = new File(Paths.document, stored);
        if (file.exists) file.delete();
    } catch (e) {
        console.error('Error deleting old profile image:', e);
    }
}

/**
 * Check if onboarding has been completed
 */
export const hasCompletedOnboarding = async () => {
    try {
        const value = await AsyncStorage.getItem(KEYS.ONBOARDING_COMPLETE);
        return value === 'true';
    } catch (e) {
        console.error('Error checking onboarding:', e);
        return false;
    }
};

/**
 * Mark onboarding as complete
 */
export const setOnboardingComplete = async () => {
    try {
        await AsyncStorage.setItem(KEYS.ONBOARDING_COMPLETE, 'true');
        return true;
    } catch (e) {
        console.error('Error setting onboarding complete:', e);
        return false;
    }
};
