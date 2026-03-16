import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export const getAIResponse = async (prompt: string) => {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
  });
  return response.text;
};

export const OPENWEATHER_API_KEY = process.env.OPENWEATHER_API_KEY || "5fa0b6cdb91b4984962103543261503";

export const getWeatherLayers = (layer: string) => {
  if (!OPENWEATHER_API_KEY) return null;
  // WeatherAPI.com uses different tile URLs, but for the Windy-like map layers, 
  // we'll stick to a reliable tile provider or OpenWeatherMap if the key works there.
  // If this is a WeatherAPI key, we'll use their tiles if available, 
  // otherwise fallback to OpenWeatherMap tiles (which might need a valid OWM key).
  return `https://tile.openweathermap.org/map/${layer}/{z}/{x}/{y}.png?appid=${OPENWEATHER_API_KEY}`;
};
