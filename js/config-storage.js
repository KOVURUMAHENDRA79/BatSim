import { decode, encode } from "./algorithm-config.js";

const key = "batsim.configurations.v1";
export function library(storage) {
  function read() {
    const text = storage.getItem(key);
    if (text === null) return new Map();
    const entries = JSON.parse(text);
    if (!Array.isArray(entries) || entries.length > 12) throw Error("Invalid saved library.");
    const records = new Map();
    for (const row of entries) {
      if (!Array.isArray(row) || row.length !== 2 || !validName(row[0]) || records.has(row[0])) throw Error("Invalid saved configuration.");
      decode(row[1]);
      records.set(...row);
    }
    return records;
  }
  const validName = name => typeof name === "string" && name.trim().length > 0 && name.length <= 60;
  function write(records) { storage.setItem(key,JSON.stringify([...records])); }
  function available(records,name) {
    if (!validName(name)) throw Error("Enter a name of 1–60 characters.");
    if (records.has(name)) throw Error("Choose an unused configuration name.");
  }
  function existing(records,name) {
    if (!records.has(name)) throw Error("Select a saved configuration.");
    return records.get(name);
  }
  return {
    names:()=>[...read().keys()],
    load(name) {const records=read(); return decode(existing(records,name));},
    save(name,c) {const records=read(); available(records,name); if(records.size>=12) throw Error("Library holds 12 configurations."); records.set(name,encode(c)); write(records);},
    rename(old,name) {const records=read(); const value=existing(records,old); available(records,name); records.delete(old);records.set(name,value);write(records);},
    delete(name) {const records=read();existing(records,name);records.delete(name);write(records);}
  };
}
