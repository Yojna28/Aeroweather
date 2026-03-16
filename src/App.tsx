import React, { useState, useEffect, useCallback } from 'react';
import { MapContainer, TileLayer, useMap, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { 
  Search, 
  Wind, 
  Thermometer, 
  CloudRain, 
  Layers, 
  Navigation2, 
  Menu, 
  X,
  Droplets,
  Gauge,
  Calendar
} from 'lucide-react';
import axios from 'axios';
import { format, addHours, startOfHour } from 'date-fns';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { WeatherData, ForecastData, WeatherLayer } from './types';
import { OPENWEATHER_API_KEY, getWeatherLayers } from './services/weatherService';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Fix Leaflet marker icon issue
// @ts-ignore
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Utility for coordinate validation
const isValidCoords = (coords: any): coords is [number, number] => {
  return Array.isArray(coords) && 
         coords.length === 2 && 
         typeof coords[0] === 'number' && 
         typeof coords[1] === 'number' && 
         Number.isFinite(coords[0]) && 
         Number.isFinite(coords[1]);
};

// Utility for weather icons
const getWeatherIconUrl = (icon: string, size: '2x' | '4x' = '2x') => {
  if (!icon) return '';
  if (icon.startsWith('//')) return `https:${icon}`;
  if (icon.startsWith('http')) return icon;
  return `https://openweathermap.org/img/wn/${icon}@${size}.png`;
};

// Map controller to handle flyTo
const MapController = ({ center }: { center: [number, number] }) => {
  const map = useMap();
  useEffect(() => {
    if (!center || !Array.isArray(center) || center.length !== 2) return;
    
    const lat = Number(center[0]);
    const lon = Number(center[1]);
    
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      try {
        map.flyTo([lat, lon], 10, { duration: 1.5 });
      } catch (e) {
        console.error('Map flyTo error:', e);
      }
    } else {
      console.warn('MapController: Suppressed flyTo due to invalid coordinates:', center);
    }
  }, [center, map]);
  return null;
};

export default function App() {
  const [searchQuery, setSearchQuery] = useState('');
  const [currentWeather, setCurrentWeather] = useState<WeatherData | null>(null);
  const [forecast, setForecast] = useState<ForecastData | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([20, 0]);
  const [activeLayer, setActiveLayer] = useState<WeatherLayer>('wind_new');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [selectedForecast, setSelectedForecast] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Find the forecast closest to current time automatically when currentTime changes
  useEffect(() => {
    if (!forecast) return;
    
    const nowTs = currentTime.getTime() / 1000;
    const realNowTs = new Date().getTime() / 1000;
    
    // If it's within 1.5 hours of "real now", show current weather
    if (Math.abs(nowTs - realNowTs) < 5400) {
      setSelectedForecast(null);
      return;
    }

    const closest = forecast.list.reduce((prev, curr) => {
      return Math.abs(curr.dt - nowTs) < Math.abs(prev.dt - nowTs) ? curr : prev;
    });

    setSelectedForecast(closest);
  }, [currentTime, forecast]);

  const displayWeather = selectedForecast ? {
    name: currentWeather?.name || '',
    main: {
      temp: selectedForecast.main.temp,
      feels_like: selectedForecast.main.feels_like || selectedForecast.main.temp,
      humidity: selectedForecast.main.humidity || 0,
      pressure: selectedForecast.main.pressure || 0
    },
    weather: selectedForecast.weather,
    wind: selectedForecast.wind,
    coord: currentWeather?.coord || { lat: 0, lon: 0 }
  } : currentWeather;

  const fetchWeather = useCallback(async (lat: number, lon: number, name?: string) => {
    if (!OPENWEATHER_API_KEY) return;
    setIsLoading(true);
    
    const query = name ? name : `${lat},${lon}`;
    
    try {
      // 1. Try WeatherAPI first (since the key provided is a WeatherAPI key)
      const res = await axios.get(`https://api.weatherapi.com/v1/forecast.json?key=${OPENWEATHER_API_KEY}&q=${query}&days=5&aqi=no`);
      const data = res.data;
      
      setCurrentWeather({
        name: data.location.name,
        main: {
          temp: data.current.temp_c,
          feels_like: data.current.feelslike_c,
          humidity: data.current.humidity,
          pressure: data.current.pressure_mb
        },
        weather: [{
          main: data.current.condition.text,
          description: data.current.condition.text,
          icon: data.current.condition.icon
        }],
        wind: {
          speed: data.current.wind_kph / 3.6,
          deg: data.current.wind_degree
        },
        coord: { lat: data.location.lat, lon: data.location.lon }
      } as any);

      setForecast({
        list: data.forecast.forecastday.flatMap((day: any) => 
          day.hour.map((h: any) => ({
            dt: h.time_epoch,
            main: { 
              temp: h.temp_c,
              feels_like: h.feelslike_c,
              humidity: h.humidity,
              pressure: h.pressure_mb
            },
            weather: [{ 
              main: h.condition.text,
              description: h.condition.text,
              icon: h.condition.icon
            }],
            wind: { 
              speed: h.wind_kph / 3.6,
              deg: h.wind_degree
            },
            dt_txt: h.time
          }))
        )
      } as any);

      const newLat = Number(data.location?.lat);
      const newLon = Number(data.location?.lon);
      if (isValidCoords([newLat, newLon])) {
        setMapCenter([newLat, newLon]);
      } else {
        console.warn('Invalid coords from WeatherAPI:', data.location);
      }
      setIsSidebarOpen(true);
    } catch (error: any) {
      console.error('WeatherAPI failed, trying OpenWeatherMap:', error);
      // 2. Fallback to OpenWeatherMap
      try {
        const owmQuery = name ? `q=${encodeURIComponent(name)}` : `lat=${lat}&lon=${lon}`;
        const [weatherRes, forecastRes] = await Promise.all([
          axios.get(`https://api.openweathermap.org/data/2.5/weather?${owmQuery}&units=metric&appid=${OPENWEATHER_API_KEY}`),
          axios.get(`https://api.openweathermap.org/data/2.5/forecast?${owmQuery}&units=metric&appid=${OPENWEATHER_API_KEY}`)
        ]);
        
        setCurrentWeather(weatherRes.data);
        setForecast(forecastRes.data);
        
        const newLat = Number(weatherRes.data.coord?.lat);
        const newLon = Number(weatherRes.data.coord?.lon);
        
        if (isValidCoords([newLat, newLon])) {
          setMapCenter([newLat, newLon]);
        } else {
          console.warn('Invalid coords from OWM:', weatherRes.data.coord);
        }
        setIsSidebarOpen(true);
      } catch (e) {
        console.error('All weather services failed:', e);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query || !OPENWEATHER_API_KEY) return;
    
    await fetchWeather(0, 0, query);
    setSearchQuery('');
  };

  const handleTimelineClick = (hour: Date) => {
    setCurrentTime(hour);
  };

  const handleDayClick = (dt: number) => {
    const date = new Date(dt * 1000);
    setCurrentTime(date);
  };
  const handleLocationClick = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          const lat = Number(latitude);
          const lon = Number(longitude);
          
          if (isValidCoords([lat, lon])) {
            fetchWeather(lat, lon);
          }
        },
        (error) => {
          console.error('Geolocation error:', error);
        }
      );
    }
  };

  // Generate timeline markers (24 hours for the selected day)
  const timelineHours = Array.from({ length: 24 }, (_, i) => addHours(startOfHour(currentTime), i));

  return (
    <div className="relative w-full h-screen bg-black font-sans text-white overflow-hidden">
      {/* Map Background */}
      <MapContainer 
        center={isValidCoords(mapCenter) ? mapCenter : [20, 0]} 
        zoom={3} 
        zoomControl={false}
        className="h-full w-full z-0"
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        {getWeatherLayers(activeLayer) && (
          <TileLayer
            key={activeLayer}
            url={getWeatherLayers(activeLayer)!}
            opacity={0.6}
          />
        )}
        <MapController center={mapCenter} />
      </MapContainer>

      {/* Top Search Bar */}
      <div className="absolute top-6 left-6 right-6 z-10 flex items-center gap-4 pointer-events-none">
        <form 
          onSubmit={handleSearch}
          className="pointer-events-auto flex-1 max-w-md relative group flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 group-focus-within:text-blue-400 transition-colors" />
            <input
              type="text"
              placeholder="Search city or location..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-12 pl-12 pr-4 bg-white/90 backdrop-blur-xl border border-black/10 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-all placeholder:text-gray-500 text-black shadow-lg"
            />
          </div>
          <button 
            type="submit"
            className="px-6 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-medium transition-all active:scale-95 shadow-lg flex items-center justify-center"
          >
            Search
          </button>
        </form>
        <button 
          onClick={handleLocationClick}
          className="pointer-events-auto w-12 h-12 flex items-center justify-center bg-black/40 backdrop-blur-xl border border-white/10 rounded-2xl hover:bg-white/10 transition-all active:scale-95"
        >
          <Navigation2 className="w-5 h-5" />
        </button>
      </div>

      {/* Right Side Layer Controls */}
      <div className="absolute right-6 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-3">
        {[
          { id: 'wind_new', icon: Wind, label: 'Wind' },
          { id: 'temp_new', icon: Thermometer, label: 'Temp' },
          { id: 'precipitation_new', icon: CloudRain, label: 'Rain' },
          { id: 'pressure_new', icon: Gauge, label: 'Pressure' },
        ].map((layer) => (
          <button
            key={layer.id}
            onClick={() => setActiveLayer(layer.id as WeatherLayer)}
            className={cn(
              "group relative w-12 h-12 flex items-center justify-center rounded-2xl transition-all border",
              activeLayer === layer.id 
                ? "bg-blue-600 border-blue-400 shadow-[0_0_20px_rgba(59,130,246,0.5)]" 
                : "bg-black/40 backdrop-blur-xl border-white/10 hover:bg-white/10"
            )}
          >
            <layer.icon className="w-5 h-5" />
            <span className="absolute right-14 px-3 py-1.5 bg-black/80 backdrop-blur-md border border-white/10 rounded-lg text-xs font-medium opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
              {layer.label}
            </span>
          </button>
        ))}
      </div>

      {/* Bottom Timeline */}
      <div className="absolute bottom-10 left-6 right-6 z-10">
        <div className="glass-panel p-6 rounded-3xl max-w-4xl mx-auto">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 relative group/cal">
                <Calendar className="w-4 h-4 text-blue-400" />
                <input 
                  type="date" 
                  className="absolute inset-0 opacity-0 cursor-pointer z-10"
                  onChange={(e) => {
                    if (e.target.value) {
                      setCurrentTime(new Date(e.target.value));
                    }
                  }}
                />
                <span className="text-sm font-medium text-gray-300 group-hover/cal:text-blue-400 transition-colors">
                  {format(currentTime, 'EEEE, MMM d')}
                </span>
              </div>
              <button 
                onClick={() => {
                  setCurrentTime(new Date());
                  setSelectedForecast(null);
                }}
                className="text-[10px] px-2 py-1 bg-blue-600/20 hover:bg-blue-600/40 border border-blue-500/30 rounded-md text-blue-400 transition-colors"
              >
                NOW
              </button>
            </div>
            <div className="flex items-center gap-4">
              {selectedForecast && (
                <button 
                  onClick={() => {
                    setCurrentTime(new Date());
                    setSelectedForecast(null);
                  }}
                  className="text-[10px] uppercase tracking-widest text-blue-400 hover:text-blue-300 transition-colors font-bold"
                >
                  Back to Live
                </button>
              )}
              <span className="text-sm font-mono text-blue-400 font-bold">
                {format(currentTime, 'HH:00')}
              </span>
            </div>
          </div>
          <div className="relative h-12 flex items-end gap-1">
            {timelineHours.map((hour, i) => (
              <div 
                key={i} 
                className="flex-1 flex flex-col items-center gap-2 group cursor-pointer"
                onClick={() => handleTimelineClick(hour)}
              >
                <div className={cn(
                  "w-full h-1 rounded-full transition-all",
                  format(currentTime, 'HH') === format(hour, 'HH') && format(currentTime, 'yyyy-MM-dd') === format(hour, 'yyyy-MM-dd')
                    ? "bg-blue-500 h-2" 
                    : "bg-white/10 group-hover:bg-white/30"
                )} />
                <span className="text-[10px] text-gray-500 font-mono">
                  {i % 3 === 0 ? format(hour, 'HH') : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Sidebar - Forecast Details */}
      <div className={cn(
        "fixed top-0 left-0 h-full w-full sm:w-96 z-20 transition-transform duration-500 ease-in-out",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="h-full glass-panel border-r border-white/10 flex flex-col">
          <div className="p-6 flex items-center justify-between border-b border-white/5">
            <div className="flex flex-col">
              <h2 className="text-xl font-bold tracking-tight">
                {displayWeather?.name || 'Location'}
              </h2>
              {selectedForecast && (
                <span className="text-[10px] text-blue-400 font-bold uppercase tracking-widest mt-1">
                  Forecast: {format(currentTime, 'MMM d, HH:00')}
                </span>
              )}
            </div>
            <button 
              onClick={() => setIsSidebarOpen(false)}
              className="p-2 hover:bg-white/10 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-8">
            {displayWeather && (
              <div className="space-y-6">
                {/* Current Temp */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-6xl font-light tracking-tighter">
                      {Math.round(displayWeather.main.temp)}°
                    </div>
                    <div className="text-gray-400 mt-1 capitalize">
                      {displayWeather.weather[0].description}
                    </div>
                  </div>
                  <img 
                    src={getWeatherIconUrl(displayWeather.weather[0].icon, '4x')}
                    alt="weather"
                    className="w-24 h-24 -mr-4"
                  />
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 bg-white/5 rounded-2xl border border-white/5">
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2">
                      <Wind className="w-3 h-3" /> WIND
                    </div>
                    <div className="text-lg font-medium">{displayWeather.wind.speed} <span className="text-xs text-gray-500">m/s</span></div>
                  </div>
                  <div className="p-4 bg-white/5 rounded-2xl border border-white/5">
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2">
                      <Droplets className="w-3 h-3" /> HUMIDITY
                    </div>
                    <div className="text-lg font-medium">{displayWeather.main.humidity}%</div>
                  </div>
                  <div className="p-4 bg-white/5 rounded-2xl border border-white/5">
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2">
                      <Thermometer className="w-3 h-3" /> FEELS LIKE
                    </div>
                    <div className="text-lg font-medium">{Math.round(displayWeather.main.feels_like)}°</div>
                  </div>
                  <div className="p-4 bg-white/5 rounded-2xl border border-white/5">
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2">
                      <Gauge className="w-3 h-3" /> PRESSURE
                    </div>
                    <div className="text-lg font-medium">{displayWeather.main.pressure} <span className="text-xs text-gray-500">hPa</span></div>
                  </div>
                </div>

                {/* 5-Day Forecast */}
                <div className="space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-widest text-gray-500">5-Day Forecast</h3>
                  <div className="space-y-2">
                    {forecast?.list.filter((_, i) => i % 8 === 0).map((item, i) => (
                      <div 
                        key={i} 
                        onClick={() => handleDayClick(item.dt)}
                        className="flex items-center justify-between p-3 hover:bg-white/10 rounded-xl transition-colors group cursor-pointer"
                      >
                        <div className="w-12 text-sm font-medium text-gray-400 group-hover:text-white transition-colors">
                          {format(new Date(item.dt * 1000), 'EEE')}
                        </div>
                        <img 
                          src={getWeatherIconUrl(item.weather[0].icon)}
                          alt="icon"
                          className="w-8 h-8"
                        />
                        <div className="flex gap-3 text-sm">
                          <span className="font-bold">{Math.round(item.main.temp)}°</span>
                          <span className="text-gray-500">{Math.round(item.main.temp - 5)}°</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Loading Overlay */}
      {isLoading && (
        <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <div className="w-12 h-12 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
            <span className="text-sm font-medium text-blue-400 animate-pulse">Updating weather data...</span>
          </div>
        </div>
      )}

      {/* API Key Warning */}
      {!OPENWEATHER_API_KEY && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-50 glass-panel px-6 py-4 rounded-2xl border-red-500/50 flex items-center gap-4">
          <div className="w-2 h-2 bg-red-500 rounded-full animate-ping" />
          <p className="text-sm text-gray-300">
            Please add <code className="bg-white/10 px-2 py-0.5 rounded">OPENWEATHER_API_KEY</code> to your environment variables to see live weather data.
          </p>
        </div>
      )}
    </div>
  );
}
