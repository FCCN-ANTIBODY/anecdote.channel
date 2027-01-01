import { reading } from "./reading.mjs";

onmessage = ({ data }) => postMessage({ n: data.n, got: reading(data) });
