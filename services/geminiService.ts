
import { GoogleGenAI } from "@google/genai";

interface GenerateVideoParams {
    apiKey: string;
    prompt: string;
    imageFile: File | null;
    aspectRatio: '16:9' | '9:16';
    onProgress: (message: string) => void;
}

const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve((reader.result as string).split(',')[1]);
        reader.onerror = error => reject(error);
    });
};

const POLLING_INTERVAL_MS = 10000; // 10 seconds

const loadingMessages = [
    "Warming up the AI model...",
    "Analyzing your creative prompt...",
    "Composing the initial frames...",
    "This can take a few minutes, please be patient.",
    "Rendering high-resolution video...",
    "Adding finishing touches to your masterpiece...",
    "Almost there, finalizing the video stream...",
];

export const generateVideoFromApi = async ({
    apiKey,
    prompt,
    imageFile,
    aspectRatio,
    onProgress,
}: GenerateVideoParams): Promise<string> => {
    if (!apiKey) {
        throw new Error("API Key is not configured.");
    }
    
    const ai = new GoogleGenAI({ apiKey });

    let imagePayload;
    if (imageFile) {
        onProgress("Processing reference image...");
        const base64String = await fileToBase64(imageFile);
        imagePayload = {
            imageBytes: base64String,
            mimeType: imageFile.type,
        };
    }

    onProgress("Sending generation request to the model...");
    
    let operation = await ai.models.generateVideos({
        model: 'veo-3.0-generate-preview',
        prompt: prompt,
        ...(imagePayload && { image: imagePayload }),
        config: {
            numberOfVideos: 1,
            aspectRatio: aspectRatio,
        }
    });

    let messageIndex = 0;
    const updateProgress = () => {
        onProgress(loadingMessages[messageIndex]);
        messageIndex = (messageIndex + 1) % loadingMessages.length;
    };
    
    updateProgress();

    while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, POLLING_INTERVAL_MS));
        updateProgress();
        try {
            operation = await ai.operations.getVideosOperation({ operation: operation });
        } catch(e) {
            console.error("Error during polling:", e);
            throw new Error("Failed to get video generation status. The operation may have timed out or failed on the server.");
        }
    }

    if (operation.error) {
        console.error("Video generation operation failed:", operation.error);
        throw new Error(`Video generation failed: ${operation.error.message}`);
    }

    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;

    if (!downloadLink) {
        throw new Error("Video generation succeeded, but no download link was returned.");
    }

    onProgress("Fetching generated video...");

    // The download link requires the API key to be appended for access
    const authenticatedUrl = `${downloadLink}&key=${apiKey}`;

    // Fetch the video to create a blob URL. This prevents exposing the API key in the video element's src.
    const response = await fetch(authenticatedUrl);
    if (!response.ok) {
        throw new Error(`Failed to fetch the generated video. Status: ${response.statusText}`);
    }
    const videoBlob = await response.blob();
    const blobUrl = URL.createObjectURL(videoBlob);
    
    onProgress("Video ready!");

    return blobUrl;
};
