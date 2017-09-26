function range(limit){
	let result = [];
	for(var i = 0; i < limit; i++){
		result.push(i);
	}
	return result;
}


function max( ... arr){
	return Math.max(...arr);
}
module.exports = {range, max};