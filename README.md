# Findings search: notes

## What the task asks

create a node.js server, load the JSON and make it searchable by free text, entity and notes. Figure out ways to store and search - need to justify. HTTP API for the page, filters and get by id is optional. Analysts search in Estonian and in English. Crease an MCP. create the page. All running with podman. 

## What the task leaves open 

filter by type, artefact by its id, ookull == üükull, link to source, nothing about security 

## The data

### Counts  

### Traps
- Re-imports: 1032 records hold 1002 findings.
- Shared Ids. 1030 distinct Ids. _meta.count is 1032 records
- Type labels. 5 of 6 types written differently ```" email", Domain, IP, ALIAS, Handle``` and 2 lables outside of the six ```ipv4, url```. Several labels contradict their entity.
- Timestamps in three forms: 730 in UTS with Z, 180 with an offset, 122 in epoch milliseconds.
- Case ids. ```" c-117", null```
- Notes. 4 records have no ```notes```, 3 have ```null```
- 6 notes hold HTML or scripts
- 4 notes try to prompt inject
- Sources that are not web links
- Letters

## Decicions to make

