import React, { useState, useCallback } from 'react';
import { generateVideoFromApi } from './services/geminiService';
import { GenerationStatus, VideoHistoryItem } from './types';
import { UploadIcon, VideoIcon, DownloadIcon, AlertTriangleIcon, CheckCircleIcon, SparklesIcon, XIcon, LoaderIcon, FilmIcon, KeyIcon, WhatsAppIcon } from './components/Icons';

declare const FFmpeg: any; // for ffmpeg.wasm global script

// Helper to define option buttons
const OptionButton = <T extends string>({ label, value, selectedValue, setSelectedValue }: { label: string; value: T; selectedValue: T; setSelectedValue: React.Dispatch<React.SetStateAction<T>>; }) => (
    <button
        onClick={() => setSelectedValue(value)}
        className={`px-4 py-2 text-sm font-medium rounded-md transition-colors duration-200 ${selectedValue === value ? 'bg-brand-accent text-white' : 'bg-brand-surface hover:bg-brand-border/50'}`}
    >
        {label}
    </button>
);

// Helper to define toggle switches
const ToggleSwitch = ({ label, enabled, setEnabled }: { label: string; enabled: boolean; setEnabled: (enabled: boolean) => void; }) => (
    <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-brand-text-primary">{label}</span>
        <button
            onClick={() => setEnabled(!enabled)}
            className={`relative inline-flex items-center h-6 rounded-full w-11 transition-colors duration-300 focus:outline-none ${enabled ? 'bg-brand-accent' : 'bg-brand-border'}`}
        >
            <span className={`inline-block w-4 h-4 transform bg-white rounded-full transition-transform duration-300 ${enabled ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
    </div>
);


const App: React.FC = () => {
    const [apiKey, setApiKey] = useState<string>('');
    const [prompt, setPrompt] = useState<string>('');
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
    const [isSoundEnabled, setIsSoundEnabled] = useState<boolean>(true);
    const [resolution, setResolution] = useState<'720p' | '1080p'>('1080p');
    
    const [status, setStatus] = useState<GenerationStatus>(GenerationStatus.IDLE);
    const [videoUrl, setVideoUrl] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loadingMessage, setLoadingMessage] = useState<string>('');

    const [videoHistory, setVideoHistory] = useState<VideoHistoryItem[]>([]);
    const [isCombining, setIsCombining] = useState<boolean>(false);
    const [combineProgress, setCombineProgress] = useState<string>('');
    const [combinedVideoUrl, setCombinedVideoUrl] = useState<string | null>(null);
    const [combineError, setCombineError] = useState<string | null>(null);

    const [isBuyKeyModalOpen, setIsBuyKeyModalOpen] = useState<boolean>(false);


    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setImageFile(file);
            const reader = new FileReader();
            reader.onloadend = () => {
                setImagePreview(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const removeImage = () => {
        setImageFile(null);
        setImagePreview(null);
    };

    const handleGenerate = useCallback(async () => {
        if (!prompt || status === GenerationStatus.GENERATING || !apiKey) {
            if (!apiKey) setError("API Key is required.");
            if (!prompt) setError("Prompt is required.");
            return;
        }

        setStatus(GenerationStatus.GENERATING);
        setError(null);
        setVideoUrl(null);

        try {
            const generatedUrl = await generateVideoFromApi({
                apiKey,
                prompt,
                imageFile,
                aspectRatio,
                onProgress: setLoadingMessage,
            });
            setVideoUrl(generatedUrl);
            setStatus(GenerationStatus.DONE);
            const newVideo: VideoHistoryItem = {
                id: `${Date.now()}-${prompt.slice(0, 10)}`,
                url: generatedUrl,
                prompt: prompt,
            };
            setVideoHistory(prev => [...prev, newVideo]);
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
            setError(errorMessage);
            setStatus(GenerationStatus.ERROR);
        }
    }, [prompt, imageFile, aspectRatio, apiKey, status]);

    const handleCombineVideos = async () => {
        if (videoHistory.length < 2) {
            setCombineError("You need at least two videos to combine.");
            return;
        }
        setIsCombining(true);
        setCombineError(null);
        setCombinedVideoUrl(null);
        setCombineProgress("Initializing video combiner...");

        try {
            const { createFFmpeg, fetchFile } = FFmpeg;
            const ffmpeg = createFFmpeg({
                log: true,
                progress: ({ ratio }) => {
                    if (ratio >= 0 && ratio <= 1) {
                       setCombineProgress(`Processing... ${(ratio * 100).toFixed(0)}%`);
                    }
                },
            });

            setCombineProgress("Loading video engine...");
            await ffmpeg.load();

            setCombineProgress("Loading video files...");
            for (let i = 0; i < videoHistory.length; i++) {
                const video = videoHistory[i];
                const inputFileName = `input${i}.mp4`;
                ffmpeg.FS('writeFile', inputFileName, await fetchFile(video.url));
            }
            
            const concatFileContent = videoHistory.map((_, i) => `file 'input${i}.mp4'`).join('\n');
            ffmpeg.FS('writeFile', 'concat.txt', concatFileContent);

            setCombineProgress("Combining videos...");
            await ffmpeg.run('-f', 'concat', '-safe', '0', '-i', 'concat.txt', '-c', 'copy', 'output.mp4');
            
            setCombineProgress("Finalizing combined video...");
            const data = ffmpeg.FS('readFile', 'output.mp4');
            const blob = new Blob([data.buffer], { type: 'video/mp4' });
            const url = URL.createObjectURL(blob);
            setCombinedVideoUrl(url);

        } catch (e) {
            console.error(e);
            setCombineError(e instanceof Error ? e.message : "An unknown error occurred during combining.");
        } finally {
            setIsCombining(false);
            setCombineProgress("");
        }
    };


    const handleDownload = (url: string, filename: string) => {
        if (!url) return;
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className="min-h-screen bg-brand-bg flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8">
            <button
              onClick={() => setIsBuyKeyModalOpen(true)}
              className="fixed top-4 right-4 z-40 flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-accent rounded-lg shadow-md hover:bg-brand-accent-hover transition-all duration-200"
            >
              <KeyIcon className="w-4 h-4" />
              <span>Buy Key</span>
            </button>

            {isBuyKeyModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={() => setIsBuyKeyModalOpen(false)}>
                <div className="relative bg-brand-surface border border-brand-border rounded-lg shadow-xl p-6 w-full max-w-sm text-center" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => setIsBuyKeyModalOpen(false)}
                    className="absolute top-3 right-3 text-brand-text-secondary hover:text-brand-text-primary transition-colors p-1"
                  >
                    <XIcon className="w-5 h-5" />
                  </button>
                  <h2 className="text-2xl font-bold text-brand-text-primary mb-4">Get Your API Key</h2>
                  <p className="text-brand-text-secondary mb-6">Contact us via WhatsApp to purchase your key and start generating videos.</p>
                  
                  <a
                    href="https://wa.me/6281350268169"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-3 w-full px-6 py-3 text-lg font-bold text-white bg-green-500 rounded-lg shadow-md hover:bg-green-600 transition-all duration-200"
                  >
                    <WhatsAppIcon className="w-6 h-6" />
                    <span>Chat on WhatsApp</span>
                  </a>

                  <div className="mt-6">
                    <span className="text-xl text-brand-text-secondary line-through">Rp100.000</span>
                    <span className="ml-3 text-3xl font-bold text-brand-accent">Rp60.000</span>
                  </div>
                </div>
              </div>
            )}

            <div className="w-full max-w-4xl mx-auto">
                <header className="text-center mb-8">
                    <div className="flex items-center justify-center gap-2">
                        <VideoIcon className="w-8 h-8 text-brand-accent" />
                        <h1 className="text-3xl sm:text-4xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-orange-400 to-amber-500">
                            PublickCuan Veo
                        </h1>
                    </div>
                    <p className="text-brand-text-secondary mt-2">By Tiktok PublickCuan.</p>
                </header>

                <main className="space-y-6">
                    {/* API Key Input */}
                    <div className="bg-brand-surface p-4 rounded-lg border border-brand-border">
                         <label htmlFor="apiKey" className="block text-sm font-medium text-brand-text-primary mb-2">API Key</label>
                         <input
                            id="apiKey"
                            type="password"
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                            placeholder="Enter your API key here"
                            className="w-full bg-brand-bg border border-brand-border rounded-md px-3 py-2 text-brand-text-primary placeholder-brand-text-secondary focus:ring-2 focus:ring-brand-accent focus:outline-none"
                         />
                    </div>

                    {/* Prompt and Image Input */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-brand-surface p-4 rounded-lg border border-brand-border">
                            <label htmlFor="prompt" className="block text-sm font-medium text-brand-text-primary mb-2">Masukan Prompt</label>
                            <textarea
                                id="prompt"
                                value={prompt}
                                onChange={(e) => setPrompt(e.target.value)}
                                placeholder="e.g., A neon hologram of a cat driving a sports car at top speed on a rainbow road."
                                className="w-full h-48 bg-brand-bg border border-brand-border rounded-md px-3 py-2 text-brand-text-primary placeholder-brand-text-secondary focus:ring-2 focus:ring-brand-accent focus:outline-none resize-none"
                            />
                        </div>
                        <div className="bg-brand-surface p-4 rounded-lg border border-brand-border flex flex-col">
                             <label className="block text-sm font-medium text-brand-text-primary mb-2">2. Reference Image (Optional)</label>
                             {imagePreview ? (
                                <div className="relative w-full h-48 rounded-md overflow-hidden">
                                    <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                                    <button onClick={removeImage} className="absolute top-2 right-2 bg-black/50 text-white rounded-full p-1.5 hover:bg-black/80 transition-colors">
                                        <XIcon className="w-4 h-4" />
                                    </button>
                                </div>
                             ) : (
                                <label htmlFor="image-upload" className="flex-grow flex flex-col items-center justify-center w-full h-48 border-2 border-dashed border-brand-border rounded-md cursor-pointer hover:bg-brand-bg/50 transition-colors">
                                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                        <UploadIcon className="w-8 h-8 mb-3 text-brand-text-secondary" />
                                        <p className="mb-2 text-sm text-brand-text-secondary"><span className="font-semibold">Click to upload</span> or drag and drop</p>
                                        <p className="text-xs text-brand-text-secondary">PNG, JPG, GIF up to 10MB</p>
                                    </div>
                                    <input id="image-upload" type="file" className="hidden" accept="image/*" onChange={handleImageChange} />
                                </label>
                             )}
                        </div>
                    </div>

                    {/* Generation Options */}
                    <div className="bg-brand-surface p-4 rounded-lg border border-brand-border">
                        <h3 className="text-sm font-medium text-brand-text-primary mb-3">3. Generation Settings</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <h4 className="text-sm font-medium text-brand-text-secondary mb-2">Aspect Ratio</h4>
                                <div className="flex space-x-2">
                                    <OptionButton label="16:9" value="16:9" selectedValue={aspectRatio} setSelectedValue={setAspectRatio} />
                                    <OptionButton label="9:16" value="9:16" selectedValue={aspectRatio} setSelectedValue={setAspectRatio} />
                                </div>
                            </div>
                            <div>
                                <h4 className="text-sm font-medium text-brand-text-secondary mb-2">Sound</h4>
                                <ToggleSwitch label="Enable Sound" enabled={isSoundEnabled} setEnabled={setIsSoundEnabled} />
                                <p className="text-xs text-brand-text-secondary/50 mt-1 italic">(API support pending)</p>
                            </div>
                            <div>
                                <h4 className="text-sm font-medium text-brand-text-secondary mb-2">Resolution</h4>
                                <div className="flex space-x-2">
                                    <OptionButton label="720p" value="720p" selectedValue={resolution} setSelectedValue={setResolution} />
                                    <OptionButton label="1080p" value="1080p" selectedValue={resolution} setSelectedValue={setResolution} />
                                </div>
                                <p className="text-xs text-brand-text-secondary/50 mt-1 italic">(API support pending)</p>
                            </div>
                        </div>
                    </div>

                    {/* Action Button */}
                    <div className="flex justify-center">
                        <button
                            onClick={handleGenerate}
                            disabled={status === GenerationStatus.GENERATING || !prompt || !apiKey}
                            className="flex items-center justify-center gap-2 w-full max-w-xs px-6 py-3 text-base font-semibold text-white bg-brand-accent rounded-lg shadow-md hover:bg-brand-accent-hover transition-all duration-200 disabled:bg-brand-border disabled:cursor-not-allowed"
                        >
                            {status === GenerationStatus.GENERATING ? (
                                <>
                                    <LoaderIcon className="animate-spin w-5 h-5" />
                                    <span>Generating...</span>
                                </>
                            ) : (
                                <>
                                    <SparklesIcon className="w-5 h-5" />
                                    <span>Generate Video</span>
                                </>
                            )}
                        </button>
                    </div>

                    {/* Output Section */}
                    <div className="min-h-[300px] bg-brand-surface rounded-lg border border-brand-border p-4 flex items-center justify-center">
                        {status === GenerationStatus.IDLE && (
                            <div className="text-center text-brand-text-secondary">
                                <VideoIcon className="w-12 h-12 mx-auto mb-2" />
                                <p>Your generated video will appear here.</p>
                            </div>
                        )}
                        {status === GenerationStatus.GENERATING && (
                            <div className="text-center text-brand-text-secondary">
                                <LoaderIcon className="animate-spin w-12 h-12 mx-auto mb-4 text-brand-accent" />
                                <p className="font-semibold text-brand-text-primary">Generating your video...</p>
                                <p className="text-sm mt-1">{loadingMessage}</p>
                            </div>
                        )}
                        {status === GenerationStatus.ERROR && error && (
                             <div className="text-center text-red-400 bg-red-900/20 border border-red-500/30 rounded-lg p-4">
                                <AlertTriangleIcon className="w-12 h-12 mx-auto mb-2" />
                                <p className="font-semibold">Generation Failed</p>
                                <p className="text-sm mt-1">{error}</p>
                            </div>
                        )}
                        {status === GenerationStatus.DONE && videoUrl && (
                             <div className="w-full text-center">
                                <div className="flex items-center justify-center gap-2 mb-4 text-green-400">
                                  <CheckCircleIcon className="w-6 h-6" />
                                  <p className="font-semibold">Latest video generated successfully!</p>
                                </div>
                                <video key={videoUrl} controls className="w-full max-w-lg mx-auto rounded-lg aspect-video">
                                    <source src={videoUrl} type="video/mp4" />
                                    Your browser does not support the video tag.
                                </video>
                                <button
                                    onClick={() => handleDownload(videoUrl, 'PublickCuan Veo - Latest.mp4')}
                                    className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-brand-accent rounded-lg hover:bg-brand-accent-hover focus:ring-4 focus:outline-none focus:ring-brand-accent/50"
                                >
                                    <DownloadIcon className="w-4 h-4" />
                                    Download Video
                                </button>
                            </div>
                        )}
                    </div>

                    {/* History Section */}
                    {videoHistory.length > 0 && (
                        <div className="bg-brand-surface p-4 rounded-lg border border-brand-border">
                            <div className="flex flex-col sm:flex-row justify-between items-center mb-4">
                                <h3 className="text-lg font-semibold text-brand-text-primary mb-2 sm:mb-0">Generated Clips</h3>
                                <button
                                    onClick={handleCombineVideos}
                                    disabled={isCombining || videoHistory.length < 2}
                                    className="flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2 text-sm font-semibold text-white bg-brand-accent rounded-lg shadow-md hover:bg-brand-accent-hover transition-all duration-200 disabled:bg-brand-border disabled:cursor-not-allowed"
                                >
                                    {isCombining ? (
                                        <>
                                            <LoaderIcon className="animate-spin w-5 h-5" />
                                            <span>Combining...</span>
                                        </>
                                    ) : (
                                        <>
                                            <FilmIcon className="w-5 h-5" />
                                            <span>Combine All Clips</span>
                                        </>
                                    )}
                                </button>
                            </div>
                             {isCombining && <p className="text-center text-sm text-brand-text-secondary mb-4">{combineProgress}</p>}
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {videoHistory.map((item) => (
                                    <div key={item.id} className="bg-brand-bg rounded-lg border border-brand-border p-2 space-y-2">
                                        <video controls muted loop className="w-full rounded aspect-video">
                                            <source src={item.url} type="video/mp4" />
                                        </video>
                                        <p className="text-xs text-brand-text-secondary px-1 truncate" title={item.prompt}>{item.prompt}</p>
                                        <button
                                            onClick={() => handleDownload(item.url, `PublickCuan_Veo_Clip_${item.id}.mp4`)}
                                            className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-white bg-brand-border/50 rounded hover:bg-brand-border focus:ring-2 focus:outline-none focus:ring-brand-accent/50"
                                        >
                                            <DownloadIcon className="w-3 h-3" />
                                            Download Clip
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Combined Video Section */}
                    {(combinedVideoUrl || combineError) && (
                        <div className="bg-brand-surface p-4 rounded-lg border border-brand-border">
                            <h3 className="text-lg font-semibold text-brand-text-primary mb-4 text-center">Combined Video</h3>
                            {combineError && (
                                <div className="text-center text-red-400 bg-red-900/20 border border-red-500/30 rounded-lg p-4">
                                    <AlertTriangleIcon className="w-12 h-12 mx-auto mb-2" />
                                    <p className="font-semibold">Combine Failed</p>
                                    <p className="text-sm mt-1">{combineError}</p>
                                </div>
                            )}
                            {combinedVideoUrl && (
                                <div className="w-full text-center">
                                    <video key={combinedVideoUrl} controls className="w-full max-w-lg mx-auto rounded-lg aspect-video">
                                        <source src={combinedVideoUrl} type="video/mp4" />
                                        Your browser does not support the video tag.
                                    </video>
                                    <button
                                        onClick={() => handleDownload(combinedVideoUrl, 'PublickCuan Veo - Combined.mp4')}
                                        className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-brand-accent rounded-lg hover:bg-brand-accent-hover focus:ring-4 focus:outline-none focus:ring-brand-accent/50"
                                    >
                                        <DownloadIcon className="w-4 h-4" />
                                        Download Combined Video
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                </main>
            </div>
        </div>
    );
};

export default App;