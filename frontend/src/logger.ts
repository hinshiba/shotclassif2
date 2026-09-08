import {
	configureSync,
	defaultConsoleFormatter,
	getConsoleSink,
	getLogger,
} from "@logtape/logtape";

configureSync({
	sinks: {
		console: getConsoleSink({
			formatter: (r) => [...defaultConsoleFormatter(r), r.properties],
		}),
	},
	loggers: [
		{
			category: ["logtape", "meta"],
			sinks: ["console"],
			lowestLevel: "warning",
		},
		{ category: ["app"], sinks: ["console"], lowestLevel: "debug" },
		{ category: ["api"], sinks: ["console"], lowestLevel: "debug" },
	],
});

getLogger(["app"]).info("logger ok.");
