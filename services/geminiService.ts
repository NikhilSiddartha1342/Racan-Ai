import { ChatMessage, WardrobeItem } from "../types";

export const sendMessageToGemini = async (
    _history: ChatMessage[],
    currentMessage: string,
    images: WardrobeItem[],
    isShopMode: boolean = false
): Promise<ChatMessage> => {
    try {
        const serializedImages = images
            .filter(img => Boolean(img?.base64))
            .map(img => {
                const dataUrl = img.base64;
                const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
                const mimeType = img.file?.type || (mimeMatch ? mimeMatch[1] : 'image/jpeg');
                const data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
                return { mimeType, data };
            });

        const response = await fetch('/api/gemini', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                currentMessage,
                images: serializedImages,
                isShopMode,
            }),
        });

        if (!response.ok) {
            throw new Error(`Server error: ${response.status}`);
        }

        const data: ChatMessage = await response.json();
        return data;
    } catch (error) {
        console.error("Gemini API Proxy Error:", error);
        return {
            id: Date.now().toString(),
            role: 'model',
            text: "I'm having a little trouble connecting right now. Mind trying that again? ✨",
        };
    }
};
